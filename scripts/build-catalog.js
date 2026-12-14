// Build the browsable arrangement of the market (row CAT-3). Prototype. Synthetic data only. Not for clinical use.
//   node scripts/build-catalog.js           write catalog.json and CATALOG.md
//   node scripts/build-catalog.js --check   write nothing; exit 1 when they are out of date or something does not add up
// The arrangement is:
//   1 CCIS   -> Pathways | Analytics (Case, Cohort) | Building blocks (elements)
//   2 FHIR   -> Pathways (Case, Cohort) | Analytics (Case, Cohort)
// It is built from index.json (CCIS) and fhir/manifest.json (FHIR). It moves, edits and deletes nothing: released CCIS files stay at
// artefacts/<id>/<version>.json. catalog.json is a navigation layer and is NOT signed; every CCIS entry carries the checksum of the
// signed index so a reader can verify it there. No network. Reads only this repo.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const FORMAT = 'vibe-market-catalog/1';
export const NOTICE = 'Prototype. Synthetic data only. Not for clinical use. This file only arranges what the market holds. It is not signed and proves nothing about safety or who published an entry. A CCIS entry names the checksum of the signed index.json; check it there.';

// Fixed shape, so an empty slot is shown as empty and not left out.
const SKELETON = [
  { id: 'ccis', title: 'CCIS', groups: [
    { id: 'pathways', title: 'Pathways', scopes: ['case', 'cohort'] },
    { id: 'analytics', title: 'Analytics', scopes: ['case', 'cohort'] },
    { id: 'building-blocks', title: 'Building blocks (elements and element groups)', scopes: ['shared'] }] },
  { id: 'fhir', title: 'FHIR', groups: [
    { id: 'pathways', title: 'Pathways', scopes: ['case', 'cohort'] },
    { id: 'analytics', title: 'Analytics', scopes: ['case', 'cohort'] },
    { id: 'forms', title: 'Forms (VCF)', scopes: ['vcf'] }] }   // S7.07c: released VCF forms of fhir/vcf/
];
const SCOPE_TITLE = { case: 'Case', cohort: 'Cohort', shared: 'Shared', vcf: 'VCF' };
const GROUP_OF_TYPE = { pathway: 'pathways', 'analytics-package': 'analytics', 'contextual-element': 'building-blocks', 'element-group': 'building-blocks' };

const cmpVersion = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
const byKey = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
export const sha256 = (b) => createHash('sha256').update(b).digest('hex');

// Scope of a CCIS artefact, with the reason. Returns { scope, basis } or throws with a message that says what to do.
// `known` maps the id of an analytics package to its scope; a pathway without an entry form takes the scope its analytics share.
export function ccisScope(id, type, artefact, config, known = new Map()) {
  if (config.scopeOverrides?.[id]) return { scope: config.scopeOverrides[id], basis: 'set in scripts/catalog-config.json' };
  if (GROUP_OF_TYPE[type] === 'building-blocks') return { scope: 'shared', basis: 'an element is used by pathways and analytics of either scope' };
  if (type === 'analytics-package') {
    const q = String(artefact?.question ?? '');
    if (/^For this case\b/.test(q)) return { scope: 'case', basis: 'its question begins "For this case"' };
    if (/^For this cohort\b|^Across (all )?(the )?(cases|patients)\b/i.test(q)) return { scope: 'cohort', basis: 'its question is about a cohort' };
  }
  if (type === 'pathway' && artefact?.entryForm) return { scope: 'case', basis: 'it has an entry form, which is filled for one case' };
  if (type === 'pathway') {
    const scopes = new Set((artefact?.analytics ?? []).map((a) => known.get(a.ref?.id)));
    if (scopes.size === 1 && !scopes.has(undefined)) return { scope: [...scopes][0], basis: `every analytics package it calls is ${[...scopes][0]}-level` };
  }
  throw new Error(`CAT-SCOPE ${id}: cannot tell if this ${type} is case or cohort. Add it to scopeOverrides in scripts/catalog-config.json.`);
}

export function ccisTopics(id, config) {
  const prefix = id.includes('.') ? id.slice(0, id.indexOf('.')) : id;
  const t = config.topicsByPrefix?.[prefix];
  if (!t) throw new Error(`CAT-TOPIC ${id}: id family "${prefix}" has no topic. Add it to topicsByPrefix in scripts/catalog-config.json.`);
  return t;
}

function ccisEntries(index, artefacts, config) {
  const groups = new Map();
  for (const e of index.entries) { if (!groups.has(e.id)) groups.set(e.id, []); groups.get(e.id).push(e); }
  const out = [], known = new Map();
  // Analytics and building blocks first, so that a pathway can take its scope from the analytics it calls.
  const order = [...groups].sort(([, a], [, b]) => (a[0].type === 'pathway') - (b[0].type === 'pathway'));
  for (const [id, list] of order) {
    list.sort((a, b) => cmpVersion(a.version, b.version));
    const latest = list[list.length - 1];
    const group = GROUP_OF_TYPE[latest.type];
    if (!group) throw new Error(`CAT-TYPE ${id}: artefact type "${latest.type}" has no place in the catalog. Add it in scripts/build-catalog.js.`);
    const art = JSON.parse(artefacts[latest.path]);
    const { scope, basis } = ccisScope(id, latest.type, art, config, known);
    if (latest.type === 'analytics-package') known.set(id, scope);
    out.push({
      key: `ccis/${group}/${scope}/${id}`, id, title: art.manifest?.name ?? id, type: latest.type, topics: ccisTopics(id, config), status: latest.status,
      latest: latest.version, scopeBasis: basis,
      versions: list.map((v) => ({ version: v.version, status: v.status, checksum: v.checksum, path: v.path })),
      uses: [...new Set((latest.references ?? []).map((r) => r.id))].sort(),
      _group: group, _scope: scope
    });
  }
  return out;
}

const fileRef = (m, p) => { const f = m.files.find((x) => x.path === p); return { path: p, role: f.role, sha256: f.sha256, bytes: f.bytes }; };

function fhirEntries(m) {
  const out = [], caseKey = new Map();
  for (const a of m.case.analytics) caseKey.set(a.id, `fhir/analytics/case/${a.id}`);
  for (const a of m.case.analytics) {
    out.push({
      key: caseKey.get(a.id), id: a.id, title: a.title, kind: 'analytic', delivery: 'listing', topics: a.topics, status: 'demo', version: a.version,
      modes: a.modes, usedBy: a.usedBy.map((p) => `fhir/pathways/case/${p}`), implementedIn: a.implementedIn, _group: 'analytics', _scope: 'case'
    });
  }
  for (const p of m.case.pathways) {
    out.push({
      key: `fhir/pathways/case/${p.id}`, id: p.id, title: p.title, kind: 'pathway', delivery: 'definition-file', topics: p.topics, status: p.status === 'starter' ? 'demo' : p.status,
      sourceStatus: p.status, appliesWhen: p.appliesWhen.conditions ?? [], files: p.files.map((f) => fileRef(m, f)),
      steps: p.steps.map((s) => ({ analytic: s.analytic, key: caseKey.get(s.analytic) ?? null, optional: s.optional })),
      source: m.sources.case, _group: 'pathways', _scope: 'case'
    });
  }
  const mod = new Map(m.cohort.modules.map((x) => [x.key, x]));
  for (const a of m.cohort.analytics) {
    const md = mod.get(a.module);
    out.push({
      key: `fhir/analytics/cohort/${a.id}`, id: a.id, title: a.title, kind: 'analytic', delivery: 'definition-file', topics: a.topics, status: md.status, version: md.version,
      module: a.module, modes: a.modes, description: a.description, files: [fileRef(m, a.file), ...(md.rules ? [fileRef(m, md.rules)] : [])], implementedIn: a.implementedIn, _group: 'analytics', _scope: 'cohort'
    });
  }
  return out;
}

// S7.07c: released VCF forms and their package, from fhir/vcf/manifest.json. vcf = { manifest, texts: { path: text } }; null when the folder is absent.
// The topic of a form comes from config.formTopics (an id not listed stops the build, as for CCIS prefixes: nothing is filed by guess).
function vcfEntries(vcf, config) {
  if (!vcf) return [];
  const out = [], ref = (f) => ({ path: f.path, role: f.role, sha256: f.sha256, bytes: f.bytes });
  const formKey = (id, version) => `fhir/forms/vcf/${id}/${version}`;
  for (const f of vcf.manifest.files.filter((x) => x.role === 'form')) {
    const topics = config.formTopics?.[f.id];
    if (!topics) throw new Error(`CAT-TOPIC the VCF form "${f.id}" has no topic in scripts/catalog-config.json (formTopics). Add one; nothing is filed by guess.`);
    const body = JSON.parse(vcf.texts[f.path] ?? '{}');
    out.push({ key: formKey(f.id, f.version), id: f.id, title: body.title ?? f.id, kind: 'form', delivery: 'definition-file', topics, status: body.status ?? 'unknown', version: f.version,
      files: [ref(f)], source: vcf.manifest.source, _group: 'forms', _scope: 'vcf' });
  }
  const topicOf = new Map(out.map((e) => [e.key, e.topics]));
  for (const f of vcf.manifest.files.filter((x) => x.role === 'package')) {
    const body = JSON.parse(vcf.texts[f.path] ?? '{}'), keys = (body.forms ?? []).map((x) => formKey(x.id, x.version));
    out.push({ key: `fhir/forms/vcf/package-${f.id}/${f.version}`, id: f.id, title: `Released package ${f.id}`, kind: 'form-package', delivery: 'definition-file',
      topics: [...new Set(keys.flatMap((k) => topicOf.get(k) ?? []))].sort(), status: body.status ?? 'unknown', version: f.version, forms: keys, files: [ref(f)], source: vcf.manifest.source, _group: 'forms', _scope: 'vcf' });
  }
  return out;
}

// Pure. inputs: { index, artefacts: { path: text }, fhir: manifest, vcf?: { manifest, texts } }. Returns the catalog object.
export function buildCatalog({ index, artefacts, fhir, vcf = null }, config) {
  const all = [...ccisEntries(index, artefacts, config), ...fhirEntries(fhir), ...vcfEntries(vcf, config)];
  const sections = SKELETON.map((s) => ({
    id: s.id, title: s.title,
    groups: s.groups.map((g) => ({
      id: g.id, title: g.title,
      scopes: g.scopes.map((sc) => {
        const entries = all.filter((e) => e.key.startsWith(`${s.id}/${g.id}/${sc}/`)).sort(byKey).map(({ _group, _scope, ...e }) => e);
        const slot = `${s.id}/${g.id}/${sc}`;
        return { id: sc, title: SCOPE_TITLE[sc], ...(entries.length === 0 && config.emptyNotes?.[slot] ? { note: config.emptyNotes[slot] } : {}), entries };
      })
    }))
  }));
  const placed = sections.flatMap((s) => s.groups.flatMap((g) => g.scopes.flatMap((c) => c.entries)));
  if (placed.length !== all.length) throw new Error('CAT-PLACE some entries fit no slot of the arrangement');
  const byTopic = {};
  for (const e of placed) for (const t of e.topics) (byTopic[t] ??= []).push(e.key);
  for (const t of Object.keys(byTopic)) byTopic[t].sort();
  return { format: FORMAT, notice: NOTICE, sources: { ccis: { index: 'index.json', format: index.format }, fhir: fhir.sources, ...(vcf ? { vcf: vcf.manifest.source } : {}) }, counts: { entries: placed.length, ccis: placed.filter((e) => e.key.startsWith('ccis/')).length, fhir: placed.filter((e) => e.key.startsWith('fhir/')).length }, sections, byTopic: Object.fromEntries(Object.keys(byTopic).sort().map((t) => [t, byTopic[t]])) };
}

export const toJson = (c) => JSON.stringify(c, null, 2) + '\n';

export function renderMarkdown(c) {
  const L = ['# Marketplace catalog', '', `**${NOTICE.split('. This file')[0]}.**`, '', 'Generated by `node scripts/build-catalog.js` from `index.json`, `fhir/manifest.json` and `fhir/vcf/manifest.json`. Do not edit by hand. Machine-readable form: `catalog.json`.', ''];
  let n = 0;
  for (const s of c.sections) {
    n++; L.push(`## ${n}. ${s.title}`, '');
    for (const g of s.groups) {
      L.push(`### ${g.title}`, '');
      for (const sc of g.scopes) {
        L.push(sc.id === 'shared' ? `${sc.entries.length} entries` : `**${sc.title}** (${sc.entries.length})`, '');
        if (!sc.entries.length) L.push(`_None yet._${sc.note ? ' ' + sc.note : ''}`, '');
        for (const e of sc.entries) {
          const ver = e.latest ?? e.version;
          const meta = [e.topics.join(', '), e.status, ver ? (String(ver).includes('.') ? `v${ver}` : `rev ${ver}`) : null, e.modes?.length ? `modes ${e.modes.join(' ')}` : null, e.versions?.length > 1 ? `${e.versions.length} versions` : null].filter(Boolean).join(' · ');
          L.push(`- \`${e.id}\` ${e.title} (${meta})${e.delivery === 'listing' ? ' [listing: code lives in the app]' : ''}`);
        }
        if (sc.entries.length) L.push('');
      }
    }
  }
  L.push('## Browse by topic', '');
  for (const [t, keys] of Object.entries(c.byTopic)) L.push(`- **${t}**: ${keys.length} entries`);
  L.push('');
  return L.join('\n');
}

// Findings: [{ id, path }]. ctx.read(path) returns a Buffer or null.
export function verify(catalog, { index, fhir, read, vcf = null }) {
  const f = [];
  const entries = catalog.sections.flatMap((s) => s.groups.flatMap((g) => g.scopes.flatMap((c) => c.entries)));
  const seen = new Set();
  for (const e of entries) { if (seen.has(e.key)) f.push({ id: 'CAT-DUP', path: e.key }); seen.add(e.key); }
  const held = new Map(index.entries.map((e) => [`${e.id}@${e.version}`, e]));
  const listed = new Map();
  for (const e of entries.filter((x) => x.key.startsWith('ccis/'))) for (const v of e.versions) {
    const k = `${e.id}@${v.version}`; listed.set(k, (listed.get(k) ?? 0) + 1);
    const h = held.get(k);
    if (!h) f.push({ id: 'CAT-CCIS-UNKNOWN', path: k });
    else if (h.checksum !== v.checksum || h.path !== v.path) f.push({ id: 'CAT-CCIS-MISMATCH', path: k });
  }
  for (const k of held.keys()) if (listed.get(k) !== 1) f.push({ id: listed.has(k) ? 'CAT-CCIS-TWICE' : 'CAT-CCIS-MISSING', path: k });
  const manifestFiles = new Map(fhir.files.map((x) => [x.path, x]));
  for (const x of fhir.files) {
    const b = read(x.path);
    if (b === null) f.push({ id: 'CAT-FHIR-FILE-MISSING', path: x.path });
    else if (sha256(b) !== x.sha256 || b.length !== x.bytes) f.push({ id: 'CAT-FHIR-FILE-CHANGED', path: x.path });
  }
  const used = new Set();
  for (const e of entries.filter((x) => x.key.startsWith('fhir/') && !x.key.startsWith('fhir/forms/'))) {
    for (const r of e.files ?? []) { used.add(r.path); const m = manifestFiles.get(r.path); if (!m || m.sha256 !== r.sha256) f.push({ id: 'CAT-FHIR-FILE-REF', path: `${e.key} -> ${r.path}` }); }
    for (const s of e.steps ?? []) if (!s.key || !seen.has(s.key)) f.push({ id: 'CAT-FHIR-STEP', path: `${e.key} -> ${s.analytic}` });
    for (const u of e.usedBy ?? []) if (!seen.has(u)) f.push({ id: 'CAT-FHIR-USEDBY', path: `${e.key} -> ${u}` });
  }
  for (const p of manifestFiles.keys()) if (!used.has(p)) f.push({ id: 'CAT-FHIR-FILE-UNLISTED', path: p });
  // S7.07c: the VCF forms. Every file of fhir/vcf/manifest.json is there, unchanged, and listed by exactly one entry; a package names only forms the catalog holds.
  const forms = entries.filter((x) => x.key.startsWith('fhir/forms/vcf/'));
  if (!vcf) { if (forms.length) f.push({ id: 'CAT-VCF-NO-MANIFEST', path: 'fhir/vcf/manifest.json' }); }
  else {
    const vfiles = new Map(vcf.manifest.files.map((x) => [x.path, x])), vused = new Map();
    for (const x of vcf.manifest.files) {
      const b = read(x.path);
      if (b === null) f.push({ id: 'CAT-VCF-FILE-MISSING', path: x.path });
      else if (sha256(b) !== x.sha256 || b.length !== x.bytes) f.push({ id: 'CAT-VCF-FILE-CHANGED', path: x.path });
    }
    for (const e of forms) {
      for (const r of e.files ?? []) { vused.set(r.path, (vused.get(r.path) ?? 0) + 1); const m = vfiles.get(r.path); if (!m || m.sha256 !== r.sha256) f.push({ id: 'CAT-VCF-FILE-REF', path: `${e.key} -> ${r.path}` }); }
      for (const k of e.forms ?? []) if (!seen.has(k)) f.push({ id: 'CAT-VCF-PACKAGE-FORM', path: `${e.key} -> ${k}` });
    }
    for (const p of vfiles.keys()) if (vused.get(p) !== 1) f.push({ id: vused.has(p) ? 'CAT-VCF-FILE-TWICE' : 'CAT-VCF-FILE-UNLISTED', path: p });
  }
  return f;
}

const WORDS = {
  'CAT-STALE': 'catalog.json or CATALOG.md is not what the market now produces. Run: node scripts/build-catalog.js',
  'CAT-DUP': 'two entries have the same key.',
  'CAT-CCIS-UNKNOWN': 'the catalog names a CCIS version that index.json does not hold.',
  'CAT-CCIS-MISMATCH': 'a CCIS entry differs from index.json in checksum or path.',
  'CAT-CCIS-MISSING': 'a released CCIS artefact is in index.json but not in the catalog, so it cannot be found by browsing.',
  'CAT-CCIS-TWICE': 'a released CCIS artefact is listed twice.',
  'CAT-FHIR-FILE-MISSING': 'a file named in fhir/manifest.json is not there.',
  'CAT-FHIR-FILE-CHANGED': 'a file under fhir/ no longer matches the checksum in fhir/manifest.json. Re-import it, do not edit it.',
  'CAT-FHIR-FILE-REF': 'an entry points at a file the manifest does not describe.',
  'CAT-FHIR-FILE-UNLISTED': 'a file in the manifest is used by no entry.',
  'CAT-FHIR-STEP': 'a pathway step names an analytic the catalog does not hold.',
  'CAT-FHIR-USEDBY': 'an analytic names a pathway the catalog does not hold.',
  'CAT-VCF-NO-MANIFEST': 'the catalog lists VCF forms but fhir/vcf/manifest.json is not there.',
  'CAT-VCF-FILE-MISSING': 'a file named in fhir/vcf/manifest.json is not there.',
  'CAT-VCF-FILE-CHANGED': 'a file under fhir/vcf/ no longer matches the checksum in fhir/vcf/manifest.json. Re-import it with scripts/import-vcf-forms.js, do not edit it.',
  'CAT-VCF-FILE-REF': 'a form entry points at a file the VCF manifest does not describe.',
  'CAT-VCF-FILE-UNLISTED': 'a file in the VCF manifest is used by no catalog entry.',
  'CAT-VCF-FILE-TWICE': 'a file in the VCF manifest is used by more than one catalog entry.',
  'CAT-VCF-PACKAGE-FORM': 'a released package names a form the catalog does not hold.'
};

function load() {
  const config = JSON.parse(readFileSync(join(ROOT, 'scripts/catalog-config.json'), 'utf8'));
  const index = JSON.parse(readFileSync(join(ROOT, 'index.json'), 'utf8'));
  const fhir = JSON.parse(readFileSync(join(ROOT, 'fhir/manifest.json'), 'utf8'));
  const artefacts = Object.fromEntries(index.entries.map((e) => [e.path, readFileSync(join(ROOT, e.path), 'utf8')]));
  const read = (p) => (existsSync(join(ROOT, p)) ? readFileSync(join(ROOT, p)) : null);
  let vcf = null;   // S7.07c: optional, like the folder itself
  if (existsSync(join(ROOT, 'fhir/vcf/manifest.json'))) {
    const manifest = JSON.parse(readFileSync(join(ROOT, 'fhir/vcf/manifest.json'), 'utf8'));
    vcf = { manifest, texts: Object.fromEntries(manifest.files.map((x) => [x.path, read(x.path)?.toString('utf8')]).filter((x) => x[1] !== undefined)) };
  }
  return { config, index, fhir, artefacts, read, vcf };
}

function main() {
  const check = process.argv.includes('--check');
  let w;
  try { w = load(); } catch (e) { console.error(`CAT-LOAD ${e.message}`); console.error('in plain words: a file that index.json or fhir/manifest.json names could not be read. Run the market check first: node scripts/check-market.js --ccis <ccis-dir>'); process.exit(1); }
  let catalog;
  try { catalog = buildCatalog(w, w.config); } catch (e) { console.error(e.message); process.exit(1); }
  const json = toJson(catalog), md = renderMarkdown(catalog);
  if (!check) {
    writeFileSync(join(ROOT, 'catalog.json'), json); writeFileSync(join(ROOT, 'CATALOG.md'), md);
    console.log(`catalog written: ${catalog.counts.entries} entries (${catalog.counts.ccis} CCIS, ${catalog.counts.fhir} FHIR)`);
  }
  const findings = verify(catalog, w);
  const cur = (p) => (existsSync(join(ROOT, p)) ? readFileSync(join(ROOT, p), 'utf8') : null);
  if (check) { if (cur('catalog.json') !== json) findings.push({ id: 'CAT-STALE', path: 'catalog.json' }); if (cur('CATALOG.md') !== md) findings.push({ id: 'CAT-STALE', path: 'CATALOG.md' }); }
  const said = new Set();
  for (const x of findings) { console.log(`${x.id} ${x.path}`); if (!said.has(x.id)) { said.add(x.id); console.log(`in plain words: ${WORDS[x.id] ?? x.id}`); } }
  if (findings.length) process.exit(1);
  if (check) console.log('catalog check passed');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
