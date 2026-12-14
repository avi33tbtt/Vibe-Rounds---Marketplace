'use strict';
// S7.12b: builds install-list.json from fhir/manifest.json and index.json (S7.12c). PROTOTYPE. Synthetic data only. Not for clinical use.
//   node scripts/build-install-list.js            write install-list.json
//   node scripts/build-install-list.js --check    fail if the file is missing, stale, or a listed file is missing or changed
// S7.12d: --check also reads the committed list itself: shape, every `path` present with that checksum, every `slicePath` present.
// Listed: Case pathways and profiles, Cohort disease modules (every file of the manifest, once). Not listed: Case and Cohort analytics,
// which live inside the apps (manifest `implementedIn`) or inside a module file, so they have no file of their own to verify.
// S7.12c: every pathway and analytics-package of index.json (ccis-market), once per version. Contextual elements and element groups are
// parts those refer to, not installable items. Any other type is reported, never skipped silently.
// S5.17b: every `relation-set` of encyclopedia/index.json, once (kind `relation`, fits `vcf`). `dataNeeds` = what its `when` conditions read:
// `<system>|<code>` for recency, `form:<formId>` for form-completed. Module links: no file of that kind exists yet, so none is listed (none invented).
// S7.07c: released VCF forms of fhir/vcf/ (kind `form`, fits `vcf`).
// S7.11b: every `trajectory-definition` of encyclopedia/index.json, once (kind `pathway`, fits `vcf`).
// S12.08a: every disease pack `packs/<id>/pack.json` (kind `pack`, fits `vcf`): version, name and status are the manifest's own (status is never set here),
// checksum is of the manifest file, dataNeeds is empty. A manifest that fails `pack-schema.js` or sits in a folder that is not its id is a problem, not an entry.
// Deterministic: no timestamps. Checksum is read from the file itself and must equal the manifest's or the index's.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { validateInstallList, FORMAT } = require('./install-list-schema');
const { validatePack } = require('./pack-schema');

const ROOT = path.join(__dirname, '..');
const OUT = 'install-list.json';
const sha = buf => crypto.createHash('sha256').update(buf).digest('hex');
const UNVERSIONED = 'unversioned';
const CCIS_KINDS = { pathway: 'pathway', 'analytics-package': 'analytic' };
const CCIS_PARTS = ['contextual-element', 'element-group'];

// What a CCIS artefact needs in the data: analytics name element.field inputs, pathways name elements.
const ccisNeeds = a => [...new Set([
  ...(a.inputs ?? []).map(i => i.element && i.field ? `${i.element}.${i.field}` : null),
  ...(a.elements ?? []).map(e => typeof e === 'string' ? e : e.element ?? e.id),
].filter(Boolean))].sort();

// What a relation set's conditions read (the closed `when` grammar of relation-schema.js): recency and value concepts, and completed forms.
const whenNeeds = (x, out = new Set()) => {
  if (x === null || typeof x !== 'object') return out;
  if ((x.op === 'recency' || x.op === 'value') && typeof x.concept === 'string') out.add(x.concept);
  else if (x.op === 'form-completed' && typeof x.formId === 'string') out.add(`form:${x.formId}`);
  else for (const k of ['all', 'any']) if (Array.isArray(x[k])) x[k].forEach(c => whenNeeds(c, out));
  if (x.not !== undefined) whenNeeds(x.not, out);
  return out;
};
const relationNeeds = set => [...(set.relations ?? []).reduce((o, r) => whenNeeds(r.when, o), new Set())].sort();

// Pure. manifest: parsed fhir/manifest.json. read(path) -> Buffer or null. index: parsed index.json. Returns { list, problems }.
function buildInstallList(manifest, read, index = { entries: [] }, encyclopedia = { entries: [] }, vcfForms = null, packPaths = []) {
  const problems = [];
  const files = new Map((manifest.files ?? []).map(f => [f.path, f]));
  const listed = new Set();
  const entries = [];
  const entry = (kind, id, version, status, title, file, fits, dataNeeds) => {
    const f = files.get(file);
    const buf = read(file);
    if (!f) { problems.push(`${file}: not in the manifest`); return; }
    if (!buf) { problems.push(`${file}: file is missing`); return; }
    const h = sha(buf);
    if (h !== f.sha256) problems.push(`${file}: checksum differs from the manifest`);
    listed.add(file);
    entries.push({ id, kind, version, status, title, checksum: `sha256:${h}`, path: file, fits, dataNeeds });
  };
  for (const p of manifest.case?.pathways ?? []) {
    const [pathwayFile, profileFile] = [p.files?.find(f => f.includes('/pathways/')), p.files?.find(f => f.includes('/profiles/'))];
    if (pathwayFile) entry('pathway', p.id, UNVERSIONED, p.status, p.title, pathwayFile, ['case'], [...(p.appliesWhen?.minData ?? [])]);
    if (profileFile && !listed.has(profileFile)) entry('profile', path.basename(profileFile, '.json'), UNVERSIONED, 'draft', undefined, profileFile, ['case'], []);
  }
  for (const m of manifest.cohort?.modules ?? []) {
    entry('disease-module', m.key, m.version, m.status, m.title, m.file, ['cohort'], []);
    if (!m.rules) continue;   // S34.08d3: the rule pack travels with its module (no entry of its own); it is checked like any listed file
    const f = files.get(m.rules), buf = read(m.rules);
    if (!f) problems.push(`${m.rules}: not in the manifest`);
    else if (!buf) problems.push(`${m.rules}: file is missing`);
    else if (sha(buf) !== f.sha256) problems.push(`${m.rules}: checksum differs from the manifest`);
    else listed.add(m.rules);
  }
  for (const f of files.keys()) if (!listed.has(f)) problems.push(`${f}: in the manifest but not listed`);
  for (const a of index.entries ?? []) {
    if (CCIS_PARTS.includes(a.type)) continue;
    const kind = CCIS_KINDS[a.type];
    if (!kind) { problems.push(`${a.path}: index type "${a.type}" has no install kind`); continue; }
    const buf = read(a.path);
    if (!buf) { problems.push(`${a.path}: file is missing`); continue; }
    const checksum = `sha256:${sha(buf)}`;
    if (checksum !== a.checksum) problems.push(`${a.path}: checksum differs from index.json`);
    let body;
    try { body = JSON.parse(buf); } catch { problems.push(`${a.path}: is not JSON`); continue; }
    entries.push({ id: a.id, kind, version: a.version, status: a.status, title: body.manifest?.name, checksum, path: a.path, fits: ['case'], dataNeeds: ccisNeeds(body) });
  }
  for (const a of encyclopedia.entries ?? []) {
    if (a.type === 'analytics-spec') {   // S7.09b1: what Case and Cohort may compute; read by scripts/analytics-spec-reader.js. dataNeeds: `element:<id>` of each input
      const sbuf = read(a.path);
      if (!sbuf) { problems.push(`${a.path}: file is missing`); continue; }
      const schecksum = `sha256:${sha(sbuf)}`;
      if (schecksum !== a.checksum) problems.push(`${a.path}: checksum differs from encyclopedia/index.json`);
      let sbody;
      try { sbody = JSON.parse(sbuf); } catch { problems.push(`${a.path}: is not JSON`); continue; }
      entries.push({ id: a.id, kind: 'analytics-spec', version: a.version, status: a.status, title: sbody.name, checksum: schecksum, path: a.path, fits: [...(sbody.apps ?? [])], dataNeeds: [...new Set((sbody.inputs ?? []).map(i => `element:${i.elementId}`))].sort() });
      continue;
    }
    if (a.type === 'trajectory-definition') {   // S7.11b: a trajectory is a pathway for VCF. dataNeeds: `element:<id>`, `form:<id>` of its dependencies
      const tbuf = read(a.path);
      if (!tbuf) { problems.push(`${a.path}: file is missing`); continue; }
      const tchecksum = `sha256:${sha(tbuf)}`;
      if (tchecksum !== a.checksum) problems.push(`${a.path}: checksum differs from encyclopedia/index.json`);
      let tbody;
      try { tbody = JSON.parse(tbuf); } catch { problems.push(`${a.path}: is not JSON`); continue; }
      entries.push({ id: a.id, kind: 'pathway', version: a.version, status: a.status, title: tbody.name, checksum: tchecksum, path: a.path, fits: ['vcf'], dataNeeds: [...new Set((tbody.dependencies ?? []).map(d => `${d.kind}:${d.id}`))].sort() });
      // S7.11d: the slice beside the package (scripts/build-slices.js)
      const slicePath = `slices/${a.id}/${a.version}.json`, slice = read(slicePath);
      if (!slice) problems.push(`${slicePath}: slice is missing`);
      else Object.assign(entries[entries.length - 1], { slicePath, sliceChecksum: `sha256:${sha(slice)}` });
      continue;
    }
    if (a.type !== 'relation-set') continue;
    const buf = read(a.path);
    if (!buf) { problems.push(`${a.path}: file is missing`); continue; }
    const checksum = `sha256:${sha(buf)}`;
    if (checksum !== a.checksum) problems.push(`${a.path}: checksum differs from encyclopedia/index.json`);
    let body;
    try { body = JSON.parse(buf); } catch { problems.push(`${a.path}: is not JSON`); continue; }
    entries.push({ id: a.id, kind: 'relation', version: a.version, status: a.status, title: body.name, checksum, path: a.path, fits: ['vcf'], dataNeeds: relationNeeds(body) });
  }
  // S7.07c: every released VCF form of fhir/vcf/manifest.json, once (kind `form`, fits `vcf`; status `reviewed` because a released form has a named reviewer).
  // dataNeeds: the concepts the form is about (`<system>|<code>`). The package file of fhir/vcf/ is not an install item.
  for (const f of vcfForms?.files ?? []) {
    if (f.role !== 'form') continue;
    const fbuf = read(f.path);
    if (!fbuf) { problems.push(`${f.path}: file is missing`); continue; }
    const fh = sha(fbuf);
    if (fh !== f.sha256) { problems.push(`${f.path}: checksum differs from fhir/vcf/manifest.json`); continue; }
    let fb;
    try { fb = JSON.parse(fbuf); } catch { problems.push(`${f.path}: is not JSON`); continue; }
    entries.push({ id: f.id, kind: 'form', version: String(f.version), status: 'reviewed', title: fb.title, checksum: `sha256:${fh}`, path: f.path, fits: ['vcf'], dataNeeds: [...new Set(fb.contextConcepts ?? [])].sort() });
  }
  // S12.08a: disease packs. The pack folder is named by the pack id; nothing is listed from a manifest that fails its schema.
  for (const pp of packPaths) {
    const pbuf = read(pp);
    if (!pbuf) { problems.push(`${pp}: file is missing`); continue; }
    let pk;
    try { pk = JSON.parse(pbuf); } catch { problems.push(`${pp}: is not JSON`); continue; }
    const v = validatePack(pk);
    if (!v.ok) { problems.push(...v.errors.map(er => `${pp}: ${er}`)); continue; }
    if (pp !== `packs/${pk.id}/pack.json`) { problems.push(`${pp}: the folder must be named by the pack id "${pk.id}"`); continue; }
    entries.push({ id: pk.id, kind: 'pack', version: pk.version, status: pk.status, title: pk.name, checksum: `sha256:${sha(pbuf)}`, path: pp, fits: ['vcf'], dataNeeds: [] });
  }
  for (const e of entries) if (e.title === undefined) delete e.title;
  entries.sort((a, b) => (a.kind + a.id < b.kind + b.id ? -1 : 1));
  const list = { format: FORMAT, entries };
  const v = validateInstallList(list);
  if (!v.ok) problems.push(...v.errors);
  return { list, problems };
}

// Pure. The list as committed, checked against the files, without trusting the sources it was built from.
function verifyListFiles(list, read) {
  const v = validateInstallList(list);
  if (!v.ok) return v.errors;
  const problems = [];
  for (const e of list.entries) {
    const buf = read(e.path);
    if (!buf) problems.push(`${OUT}: ${e.id}: file is missing: ${e.path}`);
    else if (`sha256:${sha(buf)}` !== e.checksum) problems.push(`${OUT}: ${e.id}: wrong checksum: ${e.path}`);
    if (e.slicePath === undefined) continue;
    const slice = read(e.slicePath);
    if (!slice) problems.push(`${OUT}: ${e.id}: slice is missing: ${e.slicePath}`);
    else if (`sha256:${sha(slice)}` !== e.sliceChecksum) problems.push(`${OUT}: ${e.id}: wrong slice checksum: ${e.slicePath}`);
  }
  return problems;
}

// S5.17d: the same checks as `--check`, as { kind, path } (no file text ever). kind: missing, invalid, stale, source, file-missing, checksum, slice-missing, slice-checksum.
function listFindings(root) {
  const out = [];
  const read = p => { try { return fs.readFileSync(path.join(root, p)); } catch { return null; } };
  const file = path.join(root, OUT);
  if (!fs.existsSync(file)) return [{ kind: 'missing', path: OUT }];
  let built;
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'fhir', 'manifest.json'), 'utf8'));
    const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
    const encyclopedia = JSON.parse(fs.readFileSync(path.join(root, 'encyclopedia', 'index.json'), 'utf8'));
    built = buildInstallList(manifest, read, index, encyclopedia, vcfOf(root), packsOf(root));
  } catch { return [{ kind: 'source', path: OUT }]; }
  for (const pr of built.problems) out.push({ kind: 'source', path: pr.split(': ')[0] });
  const have = fs.readFileSync(file, 'utf8');
  let list;
  try { list = JSON.parse(have); } catch { return [...out, { kind: 'invalid', path: OUT }]; }
  if (!validateInstallList(list).ok) return [...out, { kind: 'invalid', path: OUT }];
  if (!built.problems.length && have !== text(built.list)) out.push({ kind: 'stale', path: OUT });
  for (const e of list.entries) {
    const buf = read(e.path);
    if (!buf) out.push({ kind: 'file-missing', path: e.path });
    else if (`sha256:${sha(buf)}` !== e.checksum) out.push({ kind: 'checksum', path: e.path });
    if (e.slicePath === undefined) continue;
    const slice = read(e.slicePath);
    if (!slice) out.push({ kind: 'slice-missing', path: e.slicePath });
    else if (`sha256:${sha(slice)}` !== e.sliceChecksum) out.push({ kind: 'slice-checksum', path: e.slicePath });
  }
  return out;
}

// S12.08a: packs/<folder>/pack.json of every pack folder, in name order.
const packsOf = root => { try { return fs.readdirSync(path.join(root, 'packs'), { withFileTypes: true }).filter(d => d.isDirectory() && fs.existsSync(path.join(root, 'packs', d.name, 'pack.json'))).map(d => `packs/${d.name}/pack.json`).sort(); } catch { return []; } };
const vcfOf = root => { try { return JSON.parse(fs.readFileSync(path.join(root, 'fhir', 'vcf', 'manifest.json'), 'utf8')); } catch { return null; } };
const text = list => JSON.stringify(list, null, 2) + '\n';

function run(root, check) {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'fhir', 'manifest.json'), 'utf8'));
  const read = p => { try { return fs.readFileSync(path.join(root, p)); } catch { return null; } };
  const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  const encyclopedia = JSON.parse(fs.readFileSync(path.join(root, 'encyclopedia', 'index.json'), 'utf8'));
  const { list, problems } = buildInstallList(manifest, read, index, encyclopedia, vcfOf(root), packsOf(root));
  const out = path.join(root, OUT);
  if (check) {
    const have = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : null;
    if (have === null) problems.push(`${OUT}: missing; run node scripts/build-install-list.js`);
    else {
      if (have !== text(list)) problems.push(`${OUT}: not current; run node scripts/build-install-list.js`);
      let committed;
      try { committed = JSON.parse(have); } catch { problems.push(`${OUT}: is not JSON`); }
      if (committed !== undefined) problems.push(...verifyListFiles(committed, read));
    }
  } else if (!problems.length) fs.writeFileSync(out, text(list));
  return { list, problems };
}

if (require.main === module) {
  const check = process.argv.includes('--check');
  const { list, problems } = run(ROOT, check);
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log(`${OUT}: ${check ? 'current' : 'written'} (${list.entries.length} entries)`);
}
module.exports = { buildInstallList, verifyListFiles, run, relationNeeds, listFindings };
