// Rows CAT-2 and CAT-3: the catalog arrangement (CCIS and FHIR, pathways and analytics, case and cohort). Prototype. Synthetic data only.
// Part A uses small made-up inputs. Part B checks the real repo files (no CCIS checkout needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { buildCatalog, ccisScope, ccisTopics, verify, toJson, renderMarkdown, sha256 } from '../scripts/build-catalog.js';

const R = (p) => new URL(`../${p}`, import.meta.url);
const config = JSON.parse(readFileSync(R('scripts/catalog-config.json'), 'utf8'));

// ---------- Part A: made-up inputs ----------
const ent = (id, type, version = '0.1.0', o = {}) => ({ id, type, version, status: 'draft', path: `artefacts/${id}/${version}.json`, checksum: `sha256:${id}${version}`, references: [], ...o });
const art = (name, o = {}) => JSON.stringify({ manifest: { name }, ...o });
const mini = () => {
  const index = { format: 'ccis-market/1', entries: [
    ent('dm.core', 'contextual-element'),
    ent('dm.gap', 'analytics-package'), ent('dm.gap', 'analytics-package', '0.1.1'),
    ent('dm', 'pathway', '0.1.0', { references: [{ id: 'dm.core' }, { id: 'dm.gap' }] })] };
  const artefacts = {
    'artefacts/dm.core/0.1.0.json': art('DM core'),
    'artefacts/dm.gap/0.1.0.json': art('Gap old', { question: 'For this case, how long?' }),
    'artefacts/dm.gap/0.1.1.json': art('Gap', { question: 'For this case, how long?' }),
    'artefacts/dm/0.1.0.json': art('DM pathway', { entryForm: { sections: [] } })
  };
  const fhir = { format: 'vibe-market-fhir/1', sources: { case: { repo: 'a/b', commit: 'c1' }, cohort: { repo: 'a/c', commit: 'c2' } },
    files: [{ path: 'fhir/x.json', role: 'template', sha256: sha256(Buffer.from('{}')), bytes: 2, source: { repo: 'a/b', commit: 'c1', path: 'x.json' } },
            { path: 'fhir/m.json', role: 'disease-module', sha256: sha256(Buffer.from('[]')), bytes: 2, source: { repo: 'a/c', commit: 'c2', path: 'm.json' } }],
    case: { analytics: [{ id: 'dm2-a', title: 'A', version: '1', topics: ['diabetes'], modes: ['V1'], implementedIn: {}, usedBy: ['dm2-p'] }],
            pathways: [{ id: 'dm2-p', title: 'P', status: 'starter', topics: ['diabetes'], appliesWhen: { conditions: ['dm2'] }, steps: [{ analytic: 'dm2-a', optional: false }], files: ['fhir/x.json'] }] },
    cohort: { modules: [{ key: 'dm2', status: 'demo', version: '0.1.0' }], analytics: [{ id: 'dm2_control', title: 'C', topics: ['diabetes'], module: 'dm2', modes: ['V2'], description: 'd', file: 'fhir/m.json', implementedIn: {} }] } };
  return { index, artefacts, fhir };
};
const entriesOf = (c) => c.sections.flatMap((s) => s.groups.flatMap((g) => g.scopes.flatMap((x) => x.entries)));
const slot = (c, s, g, sc) => c.sections.find((x) => x.id === s).groups.find((x) => x.id === g).scopes.find((x) => x.id === sc);
const reader = (m) => (p) => (m[p] === undefined ? null : Buffer.from(m[p]));

test('A1 the arrangement is CCIS then FHIR, each with pathways and analytics split into case and cohort', () => {
  const c = buildCatalog(mini(), config);
  assert.deepEqual(c.sections.map((s) => s.id), ['ccis', 'fhir']);
  for (const s of c.sections) {
    assert.deepEqual(s.groups.slice(0, 2).map((g) => g.id), ['pathways', 'analytics']);
    for (const g of s.groups.slice(0, 2)) assert.deepEqual(g.scopes.map((x) => x.id), ['case', 'cohort']);
  }
});

test('A2 a CCIS id with two versions is one entry with both versions and the newest as latest', () => {
  const e = entriesOf(buildCatalog(mini(), config)).find((x) => x.id === 'dm.gap');
  assert.deepEqual(e.versions.map((v) => v.version), ['0.1.0', '0.1.1']);
  assert.equal(e.latest, '0.1.1'); assert.equal(e.title, 'Gap');
  assert.equal(e.versions[1].checksum, 'sha256:dm.gap0.1.1');
});

test('A3 a pathway lists the ids it uses, and an empty slot stays visible with its reason', () => {
  const c = buildCatalog(mini(), config);
  assert.deepEqual(entriesOf(c).find((x) => x.id === 'dm').uses, ['dm.core', 'dm.gap']);
  const empty = slot(c, 'ccis', 'analytics', 'cohort');
  assert.deepEqual(empty.entries, []); assert.match(empty.note, /No CCIS analytics package/);
});

test('A4 the scope rules: "For this case" is case, a cohort question is cohort, anything else stops the build', () => {
  assert.equal(ccisScope('x', 'analytics-package', { question: 'For this case, what?' }, config).scope, 'case');
  assert.equal(ccisScope('x', 'analytics-package', { question: 'For this cohort, what?' }, config).scope, 'cohort');
  assert.throws(() => ccisScope('x', 'analytics-package', { question: 'How many?' }, config), /CAT-SCOPE x/);
  assert.equal(ccisScope('x', 'analytics-package', { question: 'How many?' }, { scopeOverrides: { x: 'cohort' } }).scope, 'cohort');
  assert.equal(ccisScope('e', 'contextual-element', {}, config).scope, 'shared');
});

test('A5 a pathway with no entry form takes the scope its analytics share, and none when they differ', () => {
  const p = { analytics: [{ ref: { id: 'a' } }, { ref: { id: 'b' } }] };
  assert.equal(ccisScope('p', 'pathway', p, config, new Map([['a', 'case'], ['b', 'case']])).scope, 'case');
  assert.throws(() => ccisScope('p', 'pathway', p, config, new Map([['a', 'case'], ['b', 'cohort']])), /CAT-SCOPE p/);
  assert.throws(() => ccisScope('p', 'pathway', p, config, new Map([['a', 'case']])), /CAT-SCOPE p/);
});

test('A6 an id family with no topic, or an artefact type with no place, stops the build', () => {
  assert.deepEqual(ccisTopics('dm-ckd.group', config), ['diabetes', 'chronic-kidney-disease']);
  assert.deepEqual(ccisTopics('basic-emr', config), ['general']);
  assert.throws(() => ccisTopics('new.thing', config), /CAT-TOPIC new.thing/);
  const m = mini(); m.index.entries.push(ent('dm.rules', 'rule-pack')); m.artefacts['artefacts/dm.rules/0.1.0.json'] = art('R');
  assert.throws(() => buildCatalog(m, config), /CAT-TYPE dm.rules/);
});

test('A7 FHIR entries land in the right slots and point at each other', () => {
  const c = buildCatalog(mini(), config);
  assert.deepEqual(slot(c, 'fhir', 'pathways', 'case').entries.map((e) => e.id), ['dm2-p']);
  assert.deepEqual(slot(c, 'fhir', 'analytics', 'case').entries.map((e) => e.id), ['dm2-a']);
  assert.deepEqual(slot(c, 'fhir', 'analytics', 'cohort').entries.map((e) => e.id), ['dm2_control']);
  assert.deepEqual(slot(c, 'fhir', 'pathways', 'cohort').entries, []);
  const p = slot(c, 'fhir', 'pathways', 'case').entries[0];
  assert.equal(p.steps[0].key, 'fhir/analytics/case/dm2-a'); assert.equal(p.status, 'demo'); assert.equal(p.sourceStatus, 'starter');
  assert.equal(slot(c, 'fhir', 'analytics', 'case').entries[0].delivery, 'listing');
});

test('A8 the build is deterministic and the topic index lists every entry under each of its topics', () => {
  const a = toJson(buildCatalog(mini(), config)), b = toJson(buildCatalog(mini(), config));
  assert.equal(a, b);
  const c = JSON.parse(a);
  assert.ok(c.byTopic.diabetes.includes('fhir/analytics/cohort/dm2_control'));
  assert.equal(c.counts.entries, entriesOf(c).length);
  assert.match(renderMarkdown(c), /## 1\. CCIS[\s\S]*## 2\. FHIR/);
});

test('A9 verify passes on consistent input and names each kind of fault', () => {
  const m = mini(), files = { 'fhir/x.json': '{}', 'fhir/m.json': '[]' };
  const ok = () => verify(buildCatalog(m, config), { index: m.index, fhir: m.fhir, read: reader(files) });
  assert.deepEqual(ok(), []);
  const c = () => buildCatalog(m, config);
  const ids = (f) => f.map((x) => x.id);
  assert.deepEqual(ids(verify(c(), { index: { entries: [...m.index.entries, ent('dm.late', 'analytics-package')] }, fhir: m.fhir, read: reader(files) })), ['CAT-CCIS-MISSING']);
  assert.deepEqual(ids(verify(c(), { index: { entries: m.index.entries.filter((e) => e.id !== 'dm.core') }, fhir: m.fhir, read: reader(files) })), ['CAT-CCIS-UNKNOWN']);
  assert.deepEqual(ids(verify(c(), { index: { entries: m.index.entries.map((e) => (e.id === 'dm.core' ? { ...e, checksum: 'sha256:other' } : e)) }, fhir: m.fhir, read: reader(files) })), ['CAT-CCIS-MISMATCH']);
  assert.deepEqual(ids(verify(c(), { index: m.index, fhir: m.fhir, read: reader({ ...files, 'fhir/x.json': '{ }' }) })), ['CAT-FHIR-FILE-CHANGED']);
  assert.deepEqual(ids(verify(c(), { index: m.index, fhir: m.fhir, read: reader({ 'fhir/m.json': '[]' }) })), ['CAT-FHIR-FILE-MISSING']);
  const bad = c(); slot(bad, 'fhir', 'pathways', 'case').entries[0].steps[0].key = 'fhir/analytics/case/gone';
  assert.deepEqual(ids(verify(bad, { index: m.index, fhir: m.fhir, read: reader(files) })), ['CAT-FHIR-STEP']);
  const dup = c(); slot(dup, 'fhir', 'analytics', 'case').entries.push({ ...slot(dup, 'fhir', 'analytics', 'case').entries[0] });
  assert.ok(ids(verify(dup, { index: m.index, fhir: m.fhir, read: reader(files) })).includes('CAT-DUP'));
});

// S7.07c: released VCF forms in the catalog. Made-up manifest, two forms and a package.
const miniVcf = () => {
  const form = (id) => JSON.stringify({ format: 'vcf/form/1', id, version: 1, status: 'released', title: `Form ${id}` });
  const texts = { 'fhir/vcf/forms/f1/1.json': form('f1'), 'fhir/vcf/forms/f2/1.json': form('f2'), 'fhir/vcf/packages/p/1.json': JSON.stringify({ format: 'vcf/package/1', id: 'p', version: 1, status: 'released', forms: [{ id: 'f1', version: 1 }, { id: 'f2', version: 1 }] }) };
  const role = (p) => (p.includes('/packages/') ? 'package' : 'form');
  const files = Object.entries(texts).map(([path, t]) => ({ path, role: role(path), id: path.split('/')[3], version: 1, sha256: sha256(Buffer.from(t)), bytes: Buffer.byteLength(t) }));
  return { vcf: { manifest: { format: 'vibe-market-vcf-forms/1', source: { repo: 'a/v', commit: 'v1' }, files }, texts }, texts };
};
const vconfig = { ...config, formTopics: { f1: ['diabetes'], f2: ['general'] } };

test('A10 released VCF forms get their own group, with a package that names them, and every fault of the folder is named', () => {
  const m = mini(), { vcf, texts } = miniVcf(), files = { 'fhir/x.json': '{}', 'fhir/m.json': '[]', ...texts };
  const c = buildCatalog({ ...m, vcf }, vconfig), ids = (f) => f.map((x) => x.id).sort();
  assert.deepEqual(slot(c, 'fhir', 'forms', 'vcf').entries.map((e) => [e.kind, e.id, e.title]), [['form', 'f1', 'Form f1'], ['form', 'f2', 'Form f2'], ['form-package', 'p', 'Released package p']]);
  assert.deepEqual(slot(c, 'fhir', 'forms', 'vcf').entries[2].topics, ['diabetes', 'general'], 'a package has the topics of its forms');
  assert.deepEqual(c.sources.vcf, { repo: 'a/v', commit: 'v1' });
  assert.deepEqual(slot(buildCatalog(m, vconfig), 'fhir', 'forms', 'vcf').entries, [], 'no folder, an empty slot');
  const check = (over = {}, v = vcf) => verify(c, { index: m.index, fhir: m.fhir, read: reader({ ...files, ...over }), vcf: v });
  assert.deepEqual(check(), []);
  assert.deepEqual(ids(check({ 'fhir/vcf/forms/f1/1.json': '{}' })), ['CAT-VCF-FILE-CHANGED']);
  assert.deepEqual(ids(check({ 'fhir/vcf/forms/f2/1.json': undefined })), ['CAT-VCF-FILE-MISSING']);
  assert.deepEqual(ids(check({}, { ...vcf, manifest: { ...vcf.manifest, files: [...vcf.manifest.files, { ...vcf.manifest.files[0], path: 'fhir/vcf/forms/f3/1.json', id: 'f3' }] } })), ['CAT-VCF-FILE-MISSING', 'CAT-VCF-FILE-UNLISTED']);
  assert.deepEqual(ids(check({}, null)), ['CAT-VCF-NO-MANIFEST']);
  const gone = JSON.parse(JSON.stringify(c)); slot(gone, 'fhir', 'forms', 'vcf').entries = slot(gone, 'fhir', 'forms', 'vcf').entries.filter((e) => e.id !== 'f2');
  assert.deepEqual(ids(verify(gone, { index: m.index, fhir: m.fhir, read: reader(files), vcf })), ['CAT-VCF-FILE-UNLISTED', 'CAT-VCF-PACKAGE-FORM']);
  assert.throws(() => buildCatalog({ ...m, vcf }, config), /CAT-TOPIC/, 'a form with no topic stops the build');
});

// ---------- Part B: the real files ----------
const real = () => {
  const index = JSON.parse(readFileSync(R('index.json'), 'utf8')), fhir = JSON.parse(readFileSync(R('fhir/manifest.json'), 'utf8'));
  const artefacts = Object.fromEntries(index.entries.map((e) => [e.path, readFileSync(R(e.path), 'utf8')]));
  const read = (p) => (existsSync(R(p)) ? readFileSync(R(p)) : null);
  const vm = JSON.parse(readFileSync(R('fhir/vcf/manifest.json'), 'utf8'));   // S7.07c
  const vcf = { manifest: vm, texts: Object.fromEntries(vm.files.map((x) => [x.path, read(x.path).toString('utf8')])) };
  return { index, fhir, artefacts, read, vcf };
};

test('B1 catalog.json and CATALOG.md are what the market produces now, and verify finds nothing', () => {
  const w = real(), c = buildCatalog(w, config);
  assert.equal(readFileSync(R('catalog.json'), 'utf8'), toJson(c), 'run: node scripts/build-catalog.js');
  assert.equal(readFileSync(R('CATALOG.md'), 'utf8'), renderMarkdown(c), 'run: node scripts/build-catalog.js');
  assert.deepEqual(verify(c, w), []);
});

test('B2 every released CCIS artefact is listed exactly once and no released file moved', () => {
  const w = real(), c = JSON.parse(readFileSync(R('catalog.json'), 'utf8'));
  const listed = entriesOf(c).filter((e) => e.key.startsWith('ccis/')).flatMap((e) => e.versions.map((v) => `${e.id}@${v.version}`)).sort();
  assert.deepEqual(listed, w.index.entries.map((e) => `${e.id}@${e.version}`).sort());
  for (const e of w.index.entries) assert.equal(`sha256:${sha256(readFileSync(R(e.path)))}`, e.checksum);
});

test('B3 DM2 and HTN are present on the case side and the cohort side of FHIR', () => {
  const c = JSON.parse(readFileSync(R('catalog.json'), 'utf8'));
  const ids = (s, g, sc) => slot(c, s, g, sc).entries.map((e) => e.id);
  for (const id of ['dm2-comprehensive', 'htn-comprehensive', 'dm2-htn-cardiometabolic']) assert.ok(ids('fhir', 'pathways', 'case').includes(id), id);
  for (const id of ['dm2-hba1c-control', 'htn-bp-control', 'dm2-htn-bundle']) assert.ok(ids('fhir', 'analytics', 'case').includes(id), id);
  for (const id of ['dm2_control', 'htn_control', 'dm2_htn_overlap']) assert.ok(ids('fhir', 'analytics', 'cohort').includes(id), id);
});

test('B4 every FHIR file records the app commit it came from, and imported files carry no patient data', () => {
  const m = real().fhir;
  for (const f of m.files) { assert.match(f.source.commit, /^[0-9a-f]{40}$/); assert.ok(f.source.repo.startsWith('avi33tbtt/')); }
  const text = m.files.map((f) => readFileSync(R(f.path), 'utf8')).join('\n');
  assert.doesNotMatch(text, /\b\d{3}-\d{2}-\d{4}\b/);
});
