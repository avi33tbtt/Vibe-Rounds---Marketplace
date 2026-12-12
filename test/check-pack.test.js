'use strict';
// S13.06.2: the disease pack checker (part of S12.05). PROTOTYPE. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { checkPack } = require('../scripts/check-pack');
const { sample } = require('../scripts/pack-schema');
const { writeCases } = require('../scripts/pack-cases');

const sha = s => 'sha256:' + crypto.createHash('sha256').update(s).digest('hex');
// valid synthetic rules and generated cases for pack `id` inside `dir` (S13.06.3c); the date is fixed so the checker needs no clock
const goodCases = (dir, id = 'ckd') => {
  const rules = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'pack-cases', 'rules.dm2.json'), 'utf8')); rules.pack = id;
  write(path.join(dir, 'cases', 'rules.json'), rules); writeCases(path.join(dir, 'cases', 'rules.json'), path.join(dir, 'cases', 'generated'), '2026-12-12');
};
const write = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof o === 'string' ? o : JSON.stringify(o, null, 2)); };

// a small repo root: a Cohort module and a Case profile (both with a generator block), a pathway, an install list; plus pack `ckd`
function world(mod = (m) => m) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-'));
  const files = {
    'fhir/cohort/modules/ckd.json': { key: 'ckd', generator: { cohortShare: 0.3 } },
    'fhir/case/profiles/ckd.json': { key: 'ckd', generator: { minAge: 45 } },
    'fhir/case/pathways/ckd.json': { key: 'ckd', steps: [] }
  };
  const entries = [];
  const reg = (kind, id, version, p) => { const text = JSON.stringify(files[p], null, 2); write(path.join(root, p), text); entries.push({ id, kind, version, status: 'draft', checksum: sha(text), path: p, fits: [] }); };
  reg('disease-module', 'ckd', '0.1.0', 'fhir/cohort/modules/ckd.json');
  reg('profile', 'ckd', 'unversioned', 'fhir/case/profiles/ckd.json');
  reg('pathway', 'ckd', 'unversioned', 'fhir/case/pathways/ckd.json');
  write(path.join(root, 'install-list.json'), { format: 'vibe-market-install-list/1', entries });
  const by = k => entries.find(e => e.kind === k);
  const part = e => ({ id: e.id, version: e.version, checksum: e.checksum });
  const pack = sample();
  pack.parts = { relations: [], forms: [], pathways: [part(by('pathway'))], caseProfiles: [part(by('profile'))], caseModules: [], cohortModules: [part(by('disease-module'))], elements: [] };
  mod(pack, root);
  write(path.join(root, 'packs', 'ckd', 'pack.json'), pack);
  goodCases(path.join(root, 'packs', 'ckd'));
  return { root, dir: path.join(root, 'packs', 'ckd'), entries };
}
const msgs = r => r.faults.map(f => `${f.at}: ${f.message}`).join('\n');

test('a good pack passes', () => {
  const w = world(); const r = checkPack(w.dir, { root: w.root });
  assert.deepStrictEqual(r.faults, []); assert.strictEqual(r.ok, true);
});

test('a Cohort module with no generator block is named', () => {
  const w = world(); const f = path.join(w.root, 'fhir/cohort/modules/ckd.json');
  const text = JSON.stringify({ key: 'ckd' }); write(f, text);
  const il = JSON.parse(fs.readFileSync(path.join(w.root, 'install-list.json'), 'utf8')); il.entries.find(e => e.kind === 'disease-module').checksum = sha(text);
  write(path.join(w.root, 'install-list.json'), il);
  const pk = JSON.parse(fs.readFileSync(path.join(w.dir, 'pack.json'), 'utf8')); pk.parts.cohortModules[0].checksum = sha(text); write(path.join(w.dir, 'pack.json'), pk);
  const r = checkPack(w.dir, { root: w.root });
  assert.strictEqual(r.ok, false);
  assert.match(msgs(r), /parts\.cohortModules: ckd: has no `generator` block \(fhir\/cohort\/modules\/ckd\.json\)/);
  assert.doesNotMatch(msgs(r), /caseProfiles/);
});

test('a Case profile with no generator block is named too', () => {
  const w = world(); const f = path.join(w.root, 'fhir/case/profiles/ckd.json'); const text = JSON.stringify({ key: 'ckd', generator: 'x' }); write(f, text);
  const il = JSON.parse(fs.readFileSync(path.join(w.root, 'install-list.json'), 'utf8')); il.entries.find(e => e.kind === 'profile').checksum = sha(text); write(path.join(w.root, 'install-list.json'), il);
  const pk = JSON.parse(fs.readFileSync(path.join(w.dir, 'pack.json'), 'utf8')); pk.parts.caseProfiles[0].checksum = sha(text); write(path.join(w.dir, 'pack.json'), pk);
  assert.match(msgs(checkPack(w.dir, { root: w.root })), /parts\.caseProfiles: ckd: has no `generator` block/);
});

test('a part that is not released, or has another version or checksum, is named', () => {
  const a = world(p => { p.parts.cohortModules[0].id = 'nope'; });
  assert.match(msgs(checkPack(a.dir, { root: a.root })), /nope@0\.1\.0: is not in the install list/);
  const b = world(p => { p.parts.cohortModules[0].version = '0.2.0'; });
  assert.match(msgs(checkPack(b.dir, { root: b.root })), /ckd@0\.2\.0: is not in the install list/);
  const c = world(p => { p.parts.cohortModules[0].checksum = 'sha256:' + '0'.repeat(64); });
  assert.match(msgs(checkPack(c.dir, { root: c.root })), /is not the released one/);
});

test('a released file that changed on disk is named', () => {
  const w = world(); write(path.join(w.root, 'fhir/case/pathways/ckd.json'), '{"key":"ckd","steps":[1]}');
  assert.match(msgs(checkPack(w.dir, { root: w.root })), /no longer has its released checksum/);
});

test('every fault is listed, not only the first', () => {
  const w = world(p => { p.parts.cohortModules[0].checksum = 'sha256:' + '1'.repeat(64); p.parts.pathways[0].id = 'gone'; p.synthetic.rules = 'cases/missing.json'; p.id = 'x'; });
  const m = msgs(checkPack(w.dir, { root: w.root }));
  for (const re of [/is not the released one/, /gone@unversioned: is not in the install list/, /missing\.json is missing/, /must be the folder name/]) assert.match(m, re);
});

test('a bad manifest is reported with its schema faults, a missing one by name', () => {
  const w = world(p => { p.parts.cohortModules = []; p.parts.caseProfiles = []; });
  assert.match(msgs(checkPack(w.dir, { root: w.root })), /needs a synthetic data generator/);
  assert.match(msgs(checkPack(path.join(w.root, 'packs', 'none'), { root: w.root })), /there is no pack\.json/);
});

test('review rule: a reviewed pack cannot hold a draft part', () => {
  const w = world(p => { p.status = 'reviewed'; p.governance.reviewer = 'A. Reviewer'; p.governance.reviewedOn = '2026-12-12'; });
  assert.match(msgs(checkPack(w.dir, { root: w.root })), /the part is draft, so the pack cannot be reviewed/);
});

test('dependsOn: must exist with that exact version; a cycle is named', () => {
  const w = world(p => { p.dependsOn = [{ pack: 'core', version: '0.1.0' }]; });
  assert.match(msgs(checkPack(w.dir, { root: w.root })), /no pack core in/);
  const mk = (id, dep, version = '0.1.0') => { const p = sample(); p.id = id; p.version = version; p.dependsOn = dep ? [{ pack: dep, version: '0.1.0' }] : []; return p; };
  const a = world(); const base = path.join(a.root, 'packs');
  const good = JSON.parse(fs.readFileSync(path.join(a.dir, 'pack.json'), 'utf8'));
  for (const [id, dep] of [['aa', 'bb'], ['bb', 'aa']]) { const p = { ...good, id, dependsOn: [{ pack: dep, version: '0.1.0' }] }; write(path.join(base, id, 'pack.json'), p); write(path.join(base, id, 'cases', 'rules.json'), {}); }
  assert.match(msgs(checkPack(path.join(base, 'aa'), { root: a.root })), /makes a cycle/);
  const v = world(p => { p.dependsOn = [{ pack: 'dep', version: '0.2.0' }]; });
  write(path.join(v.root, 'packs', 'dep', 'pack.json'), { ...JSON.parse(fs.readFileSync(path.join(v.dir, 'pack.json'), 'utf8')), id: 'dep', version: '0.1.0', dependsOn: [] });
  assert.match(msgs(checkPack(v.dir, { root: v.root })), /the pack is at version 0\.1\.0/);
});

test('the real released CKD files make a passing pack, and the command line says so', () => {
  const repo = path.join(__dirname, '..');
  const il = JSON.parse(fs.readFileSync(path.join(repo, 'install-list.json'), 'utf8')).entries;
  const get = (kind, id, version) => il.find(e => e.kind === kind && e.id === id && e.version === version);
  const part = e => ({ id: e.id, version: e.version, checksum: e.checksum });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ckd-')), dir = path.join(tmp, 'ckd');
  const pack = sample();
  pack.parts = { relations: [], forms: [], pathways: [part(get('pathway', 'ckd', 'unversioned'))], caseProfiles: [part(get('profile', 'ckd', 'unversioned'))], caseModules: [], cohortModules: [part(get('disease-module', 'ckd', '0.1.0'))], elements: [] };
  write(path.join(dir, 'pack.json'), pack); goodCases(dir);
  const r = checkPack(dir, { emrDir: null }); assert.deepStrictEqual(r.faults, []);
  const cli = spawnSync(process.execPath, [path.join(repo, 'scripts', 'check-pack.js'), dir], { encoding: 'utf8' });
  assert.strictEqual(cli.status, 0, cli.stdout); assert.match(cli.stdout, /^ok /);
  const none = spawnSync(process.execPath, [path.join(repo, 'scripts', 'check-pack.js'), '--all', path.join(tmp, 'empty')], { encoding: 'utf8' });
  assert.strictEqual(none.status, 0);
});

// ---- S13.06.3a: relation sets of a pack: schema, ends inside the pack or dependsOn, signals end in a form or pathway ----
const { WHERE } = require('../scripts/check-pack');
function addPart(w, list, id, body, packDir = w.dir) {
  const where = WHERE[list], text = typeof body === 'string' ? body : JSON.stringify(body, null, 2), rel = `${where.source}/${list}/${id}.json`;
  write(path.join(w.root, rel), text);
  const entry = { id, version: '0.1.0', status: 'draft', checksum: sha(text), path: rel };
  const f = path.join(w.root, where.source === 'install' ? 'install-list.json' : 'encyclopedia/index.json');
  const reg = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { entries: [] };
  reg.entries.push(where.source === 'install' ? { ...entry, kind: where.kinds[0] } : { ...entry, type: where.kinds[0] });
  write(f, reg);
  const pk = JSON.parse(fs.readFileSync(path.join(packDir, 'pack.json'), 'utf8'));
  pk.parts[list].push({ id, version: '0.1.0', checksum: entry.checksum }); write(path.join(packDir, 'pack.json'), pk);
}
const elBody = (id, o = {}) => ({ id, version: '0.1.0', kind: 'observation', value: { valueType: 'quantity', unit: 'mL' }, ...o });
const formBody = (id, elementId, o = {}) => ({ format: 'vibe-encyclopedia-form/1', type: 'form', id, version: '0.1.0', name: id, status: 'draft', dependencies: [{ kind: 'element', id: elementId, version: '0.1.0' }], fields: [{ id: 'f1', label: 'Value', elementId, input: 'number', required: false, unit: 'mL' }], governance: { provenance: 'test', license: 'CC0-1.0' }, ...o });
const rel = (id, relationType, from, to) => ({ id, relationType, from, to, rationale: 'Demo only.', source: 'authored', reviewStatus: 'draft', version: '0.1.0' });
const relSet = (id, relations) => ({ format: 'vibe-encyclopedia-relation-set/1', type: 'relation-set', id, version: '0.1.0', name: id, status: 'draft', governance: { provenance: 'test', license: 'CC0-1.0' }, relations });
const el = id => ({ kind: 'element', id }), ends = (kind, id) => ({ kind, id });

test('relations: a pack whose signals end in a form (through measuredBy) or a pathway passes', () => {
  const w = world();
  for (const id of ['core.ckd', 'core.egfr']) addPart(w, 'elements', id, elBody(id));
  addPart(w, 'forms', 'egfr-form', formBody('egfr-form', 'core.egfr'));
  const pathwayId = JSON.parse(fs.readFileSync(path.join(w.dir, 'pack.json'), 'utf8')).parts.pathways[0].id;
  addPart(w, 'relations', 'ckd.relations', relSet('ckd.relations', [
    rel('ckd-signals-egfr', 'signals', el('core.ckd'), el('core.egfr')),
    rel('egfr-measured', 'measuredBy', el('core.egfr'), ends('form', 'egfr-form')),
    rel('ckd-signals-pathway', 'signals', el('core.ckd'), ends('pathway', pathwayId))]));
  assert.deepStrictEqual(checkPack(w.dir, { root: w.root }).faults, []);
});

test('relations: an end that is not a part of the pack is named; a rule or fhir-path end is not checked', () => {
  const w = world(); addPart(w, 'elements', 'core.ckd', elBody('core.ckd')); addPart(w, 'forms', 'egfr-form', formBody('egfr-form', 'core.ckd'));
  addPart(w, 'relations', 'ckd.relations', relSet('ckd.relations', [
    rel('ckd-measured', 'measuredBy', el('core.ckd'), ends('form', 'egfr-form')),
    rel('ckd-other-form', 'measuredBy', el('core.ckd'), ends('form', 'not-in-pack')),
    rel('ckd-fhir', 'measuredBy', el('core.ckd'), ends('fhir-path', 'Observation.value')),
    rel('stray-requires', 'requires', el('core.stray'), el('core.ckd')),
    rel('ckd-pathway', 'signals', el('core.ckd'), ends('pathway', 'other-pathway'))]));
  const m = msgs(checkPack(w.dir, { root: w.root }));
  assert.match(m, /relation ckd-other-form: to form "not-in-pack" is not a part of this pack or of a pack in dependsOn \(parts\.forms\)/);
  assert.match(m, /relation stray-requires: from element "core\.stray" is not a part of this pack/);
  assert.match(m, /relation ckd-pathway: to pathway "other-pathway" is not a part/);
  assert.doesNotMatch(m, /ckd-measured|ckd-fhir/);
});

test('relations: a signal that ends at an element with no form is named', () => {
  const w = world(); for (const id of ['core.ckd', 'core.egfr']) addPart(w, 'elements', id, elBody(id));
  addPart(w, 'relations', 'ckd.relations', relSet('ckd.relations', [rel('ckd-signals-egfr', 'signals', el('core.ckd'), el('core.egfr'))]));
  const r = checkPack(w.dir, { root: w.root });
  assert.strictEqual(r.ok, false);
  assert.match(msgs(r), /relation ckd-signals-egfr: signals ends at element "core\.egfr", which no measuredBy relation ties to a form/);
});

test('relations: a set that fails the relation schema is named, and a set that is not JSON too', () => {
  const w = world(); addPart(w, 'elements', 'core.ckd', elBody('core.ckd'));
  const bad = relSet('ckd.bad', [rel('a', 'signals', el('core.ckd'), el('core.ckd'))]); delete bad.governance;
  addPart(w, 'relations', 'ckd.bad', bad);
  addPart(w, 'relations', 'ckd.text', 'not json {');
  const m = msgs(checkPack(w.dir, { root: w.root }));
  assert.match(m, /parts\.relations: ckd\.bad: fails the relation schema: set\.governance: is required/);
  assert.match(m, /parts\.relations: ckd\.text: cannot be read as JSON/);
});

test('relations: an end may be a part of a pack in dependsOn, and a missing dependency is faulted once, under dependsOn', () => {
  const w = world(p => { p.dependsOn = [{ pack: 'core', version: '0.1.0' }]; });
  const own = JSON.parse(fs.readFileSync(path.join(w.dir, 'pack.json'), 'utf8'));
  const core = { ...own, id: 'core', version: '0.1.0', dependsOn: [], parts: { relations: [], forms: [], pathways: [], caseProfiles: [], caseModules: [], cohortModules: [], elements: [] } };
  const coreDir = path.join(w.root, 'packs', 'core'); write(path.join(coreDir, 'pack.json'), core); write(path.join(coreDir, 'cases', 'rules.json'), {});
  addPart(w, 'elements', 'core.fever', elBody('core.fever'), coreDir);
  addPart(w, 'forms', 'temp-form', formBody('temp-form', 'core.temp'), coreDir);
  addPart(w, 'elements', 'core.temp', elBody('core.temp'), coreDir);
  addPart(w, 'relations', 'core.temp-relations', relSet('core.temp-relations', [rel('temp-measured', 'measuredBy', el('core.temp'), ends('form', 'temp-form'))]), coreDir);
  addPart(w, 'relations', 'ckd.uses-core', relSet('ckd.uses-core', [rel('fever-signals-temp', 'signals', el('core.fever'), el('core.temp'))]));
  assert.deepStrictEqual(checkPack(w.dir, { root: w.root }).faults, []);
  fs.rmSync(coreDir, { recursive: true });
  const m = msgs(checkPack(w.dir, { root: w.root }));
  assert.match(m, /dependsOn: core@0\.1\.0: there is no pack core/);
  assert.match(m, /relation fever-signals-temp: from element "core\.fever" is not a part/);
});

// ---- S13.06.3b1: forms of a pack: schema, fields against their elements, dependencies inside the pack or dependsOn ----
test('forms: a good form passes; one that fails the form schema or is not JSON is named', () => {
  const w = world(); addPart(w, 'elements', 'core.egfr', elBody('core.egfr'));
  addPart(w, 'forms', 'good-form', formBody('good-form', 'core.egfr'));
  assert.deepStrictEqual(checkPack(w.dir, { root: w.root }).faults, []);
  const bad = formBody('bad-form', 'core.egfr'); delete bad.governance; addPart(w, 'forms', 'bad-form', bad);
  addPart(w, 'forms', 'text-form', 'not json {');
  const m = msgs(checkPack(w.dir, { root: w.root }));
  assert.match(m, /parts\.forms: bad-form: fails the form schema: form\.governance: is required/);
  assert.match(m, /parts\.forms: text-form: cannot be read as JSON/);
  assert.doesNotMatch(m, /good-form/);
});

test('forms: an element that is not a part of the pack, or only at another version, is named once', () => {
  const w = world(); addPart(w, 'elements', 'core.egfr', elBody('core.egfr'));
  addPart(w, 'forms', 'stray-form', formBody('stray-form', 'core.stray'));
  const other = formBody('old-form', 'core.egfr'); other.dependencies[0].version = '0.2.0'; addPart(w, 'forms', 'old-form', other);
  const m = msgs(checkPack(w.dir, { root: w.root }));
  assert.match(m, /parts\.forms: stray-form: depends on element core\.stray 0\.1\.0, which is not a part of this pack or of a pack in dependsOn/);
  assert.match(m, /parts\.forms: old-form: depends on element core\.egfr 0\.2\.0, which is not a part/);
  assert.strictEqual((m.match(/stray-form/g) || []).length, 1);
});

test('forms: a field that does not fit its element (input, unit, no value) is named', () => {
  const w = world();
  addPart(w, 'elements', 'core.coded', elBody('core.coded', { value: { valueType: 'coded' } }));
  addPart(w, 'elements', 'core.unit', elBody('core.unit'));
  addPart(w, 'elements', 'core.group', elBody('core.group', { kind: 'condition', value: undefined }));
  addPart(w, 'forms', 'input-form', formBody('input-form', 'core.coded'));
  const u = formBody('unit-form', 'core.unit'); u.fields[0].unit = 'mg'; addPart(w, 'forms', 'unit-form', u);
  addPart(w, 'forms', 'novalue-form', formBody('novalue-form', 'core.group'));
  const m = msgs(checkPack(w.dir, { root: w.root }));
  assert.match(m, /parts\.forms: input-form: input-form field f1: element core\.coded has value type coded, which needs input "choice", not "number"/);
  assert.match(m, /parts\.forms: unit-form: unit-form field f1: element core\.unit has unit mL; the field says mg/);
  assert.match(m, /parts\.forms: novalue-form: novalue-form field f1: element core\.group \(condition\) has no value/);
});

test('forms: a form may use an element of a dependsOn pack', () => {
  const w = world(p => { p.dependsOn = [{ pack: 'core', version: '0.1.0' }]; });
  const own = JSON.parse(fs.readFileSync(path.join(w.dir, 'pack.json'), 'utf8'));
  const coreDir = path.join(w.root, 'packs', 'core'); write(path.join(coreDir, 'pack.json'), { ...own, id: 'core', dependsOn: [], parts: { relations: [], forms: [], pathways: [], caseProfiles: [], caseModules: [], cohortModules: [], elements: [] } }); write(path.join(coreDir, 'cases', 'rules.json'), {});
  addPart(w, 'elements', 'core.temp', elBody('core.temp'), coreDir);
  addPart(w, 'forms', 'temp-form', formBody('temp-form', 'core.temp'));
  assert.deepStrictEqual(checkPack(w.dir, { root: w.root }).faults, []);
});

// ---- S13.06.3b2: element codes against the terminology references ----
function addTerm(w, id, system, role, release = null) {
  const rel = `encyclopedia/terminology-reference/${id}/0.1.0.json`, text = JSON.stringify({ id, system, role, release });
  write(path.join(w.root, rel), text);
  const f = path.join(w.root, 'encyclopedia/index.json'); const idx = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { entries: [] };
  idx.entries.push({ id, type: 'terminology-reference', version: '0.1.0', status: 'draft', checksum: sha(text), path: rel }); write(f, idx);
}
const LOINC = 'http://loinc.org', ICD = 'http://hl7.org/fhir/sid/icd-10';
const coded = (id, codes, crosswalks) => elBody(id, { anchor: { codes }, ...(crosswalks ? { crosswalks } : {}) });
const termWorld = () => { const w = world(); addTerm(w, 'terminology.loinc', LOINC, 'anchor'); addTerm(w, 'terminology.icd-10', ICD, 'crosswalk-only'); return w; };

test('codes: known systems pass; demo placeholder codes are reported as unverified, not faulted', () => {
  const w = termWorld();
  addPart(w, 'elements', 'core.egfr', coded('core.egfr', [{ system: LOINC, code: '62238-1', version: 'demo-1' }], [{ system: ICD, code: 'N18.9', sourceVersion: 'x' }]));
  const r = checkPack(w.dir, { root: w.root });
  assert.deepStrictEqual(r.faults, []);
  assert.strictEqual(r.unverified.length, 1);
  assert.match(r.unverified[0].message, /2 code\(s\) unverified.*anchor code terminology\.loinc 62238-1.*crosswalk terminology\.icd-10 N18\.9/);
});

test('codes: an unknown system, an ICD anchor, a missing code text and an unknown crosswalk system are named', () => {
  const w = termWorld();
  addPart(w, 'elements', 'core.a', coded('core.a', [{ system: 'http://snomed.info/sct', code: '1', version: 'demo-1' }]));
  addPart(w, 'elements', 'core.b', coded('core.b', [{ system: ICD, code: 'R50.9', version: 'demo-1' }]));
  addPart(w, 'elements', 'core.c', coded('core.c', [{ system: LOINC, code: ' ' }]));
  addPart(w, 'elements', 'core.d', coded('core.d', [{ system: LOINC, code: '1-1', version: 'demo-1' }], [{ system: 'urn:local', code: 'X1' }]));
  const m = msgs(checkPack(w.dir, { root: w.root }));
  assert.match(m, /parts\.elements: core\.a: anchor code http:\/\/snomed\.info\/sct 1: the system is not one of the repo's terminology references/);
  assert.match(m, /parts\.elements: core\.b: anchor code http:\/\/hl7\.org\/fhir\/sid\/icd-10 R50\.9: terminology\.icd-10 is crosswalk-only, so it can only be a crosswalk/);
  assert.match(m, /parts\.elements: core\.c: anchor code in system http:\/\/loinc\.org has no code text/);
  assert.match(m, /parts\.elements: core\.d: crosswalk urn:local X1: the system is not one/);
});

test('codes: a code in a system with a release and no demo version is not unverified; no codes is fine', () => {
  const w = world(); addTerm(w, 'terminology.loinc', LOINC, 'anchor', '2.77');
  addPart(w, 'elements', 'core.ok', coded('core.ok', [{ system: LOINC, code: '4548-4', version: '2.77' }]));
  addPart(w, 'elements', 'core.derived', elBody('core.derived', { kind: 'derived' }));
  const r = checkPack(w.dir, { root: w.root });
  assert.deepStrictEqual(r.faults, []); assert.deepStrictEqual(r.unverified, []);
});

// ---- S13.06.3c: checks 8 and 9, synthetic cases ----
const gen = w => path.join(w.dir, 'cases', 'generated');
const rulesFile = w => path.join(w.dir, 'cases', 'rules.json');
const run = (w, o = {}) => checkPack(w.dir, { root: w.root, emrDir: null, ...o });

test('cases: a good pack passes and says the EMR import checker was not run', () => {
  const w = world(); const r = run(w);
  assert.deepStrictEqual(r.faults, []);
  assert.strictEqual(r.skipped.length, 1); assert.match(r.skipped[0].message, /EMR import checker was not run.*EMR_DIR/);
  const cli = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'check-pack.js'), w.dir], { encoding: 'utf8', env: { ...process.env, EMR_DIR: '' } });
  assert.match(cli.stdout, /not run synthetic\.cases/);
});

test('cases: a rules file that is not valid, or is for another pack, is named', () => {
  const w = world(); write(rulesFile(w), { format: 'vibe-pack-case-rules/1' });
  assert.match(msgs(run(w)), /synthetic\.rules: the rules file is not valid/);
  const v = world(); write(rulesFile(v), { ...JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'pack-cases', 'rules.dm2.json'), 'utf8')) });
  assert.match(msgs(run(v)), /the rules are for pack "dm2", not "ckd"/);
});

test('cases: generated cases that are missing, changed, extra or from other rules are named (pack-cases --check)', () => {
  const a = world(); fs.rmSync(gen(a), { recursive: true });
  assert.match(msgs(run(a)), /there is no generated\/ folder/);
  const b = world(); fs.unlinkSync(path.join(gen(b), 'synthetic-ckd-no-rule.json'));
  assert.match(msgs(run(b)), /synthetic-ckd-no-rule\.json is missing/);
  const c = world(); const f = path.join(gen(c), 'synthetic-ckd-signals-no-data.json'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('1960-11-15', '1961-01-01'));
  assert.match(msgs(run(c)), /synthetic-ckd-signals-no-data\.json differs from what the rules produce/);
  const d = world(); write(path.join(gen(d), 'stray.json'), {});
  assert.match(msgs(run(d)), /stray\.json is not a generated case/);
  const e = world(); fs.writeFileSync(rulesFile(e), fs.readFileSync(rulesFile(e), 'utf8').replace('"windowDays": 90', '"windowDays": 60'));
  assert.match(msgs(run(e)), /rules\.json changed since the cases were generated/);
});

test('cases: all four outcomes must be shown, each with its expected result', () => {
  const w = world(); const f = path.join(gen(w), 'index.json'); const idx = JSON.parse(fs.readFileSync(f, 'utf8'));
  idx.cases = idx.cases.filter(c => c.outcome !== 'signals-old-data'); idx.cases.find(c => c.outcome === 'no-rule').expected = 'suggested'; write(f, idx);
  const m = msgs(run(w));
  assert.match(m, /the outcome "signals-old-data" is not shown/);
  assert.match(m, /the outcome "no-rule" must expect "nothing", not "suggested"/);
});

test('cases: a file name, Bundle id, resource id or tag that is not synthetic is named', () => {
  const a = world(); const f = path.join(gen(a), 'synthetic-ckd-no-rule.json'); const b = JSON.parse(fs.readFileSync(f, 'utf8'));
  b.id = 'real-patient-1'; b.entry[0].resource.id = 'mrn-12345'; b.meta.tag = []; write(f, b);
  const m = msgs(run(a));
  assert.match(m, /synthetic-ckd-no-rule\.json: Bundle id "real-patient-1" does not carry synthetic-/);
  assert.match(m, /Patient id "mrn-12345" does not carry synthetic-/);
  assert.match(m, /has no synthetic tag in meta\.tag/);
  const c = world(); fs.renameSync(path.join(gen(c), 'synthetic-ckd-no-rule.json'), path.join(gen(c), 'patient-7.json'));
  assert.match(msgs(run(c)), /patient-7\.json: the case file name must start with synthetic-ckd-/);
});

test('cases: the EMR import checker runs on every case when an EMR clone is given, and its refusals are named', () => {
  const stub = body => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'emr-')); write(path.join(d, 'src', 'import', 'check-bundle.js'), body); return d; };   // one folder each: node caches a loaded module
  const emr = stub(`exports.checkBundle = b => ({ ok: true, problems: [] });`);
  const w = world(); const ok = run(w, { emrDir: emr });
  assert.deepStrictEqual(ok.faults, []); assert.deepStrictEqual(ok.skipped, []);
  const refuse = stub(`exports.checkBundle = b => ({ ok: false, problems: [{ message: 'ICD is refused', resource: 'Condition/x' }] });`);
  const m = msgs(run(w, { emrDir: refuse }));
  assert.strictEqual((m.match(/the EMR import checker refuses it: ICD is refused \(Condition\/x\)/g) || []).length, 4);   // all four cases
  assert.match(msgs(run(w, { emrDir: path.join(emr, 'nowhere') })), /the EMR import checker cannot be loaded/);
});

test('cases: with a real EMR clone (EMR_DIR) the generated cases pass the real import checker', { skip: process.env.EMR_DIR ? false : 'set EMR_DIR to an EMR clone to run this case' }, () => {
  const w = world(); const r = run(w, { emrDir: process.env.EMR_DIR });
  assert.deepStrictEqual(r.faults, []);
});

// ---- S13.06.4: the real CKD pack ----
test('the CKD pack in packs/ passes, and --all finds it', () => {
  const repo = path.join(__dirname, '..');
  const r = checkPack(path.join(repo, 'packs', 'ckd'), { emrDir: null });
  assert.deepStrictEqual(r.faults, []);
  const cli = spawnSync(process.execPath, [path.join(repo, 'scripts', 'check-pack.js'), '--all'], { encoding: 'utf8', env: { ...process.env, EMR_DIR: '' } });
  assert.strictEqual(cli.status, 0, cli.stdout + cli.stderr); assert.match(cli.stdout, /^ok .*packs[\\/]ckd/m);
});

test('the CKD pack names a missing generator when the block is removed from the module or the profile', () => {
  const repo = path.join(__dirname, '..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'ckdreal-'));
  for (const x of ['install-list.json', 'fhir', 'artefacts', 'encyclopedia', 'packs']) fs.cpSync(path.join(repo, x), path.join(root, x), { recursive: true });
  const dir = path.join(root, 'packs', 'ckd');
  assert.deepStrictEqual(checkPack(dir, { root, emrDir: null }).faults, []);
  for (const [file, label] of [['fhir/cohort/modules/ckd.json', 'cohortModules'], ['fhir/case/profiles/ckd.json', 'caseProfiles']]) {
    const f = path.join(root, file), orig = fs.readFileSync(f, 'utf8'), body = JSON.parse(orig); delete body.generator;
    const text = JSON.stringify(body, null, 2); fs.writeFileSync(f, text);
    const ilf = path.join(root, 'install-list.json'), pkf = path.join(dir, 'pack.json'), ilo = fs.readFileSync(ilf, 'utf8'), pko = fs.readFileSync(pkf, 'utf8');   // as a re-release: new checksum in both
    const il = JSON.parse(ilo), pk = JSON.parse(pko), e = il.entries.find(x => x.path === file); e.checksum = sha(text); pk.parts[label][0].checksum = sha(text);
    write(ilf, il); write(pkf, pk);
    const m = msgs(checkPack(dir, { root, emrDir: null }));
    assert.match(m, new RegExp(`parts\\.${label}: ckd: has no \`generator\` block`)); assert.doesNotMatch(m, /checksum/);
    fs.writeFileSync(f, orig); fs.writeFileSync(ilf, ilo); fs.writeFileSync(pkf, pko);
  }
});

test('the HTN (S12.11c) pack in packs/ passes, and --all finds it', () => {
  const repo = path.join(__dirname, '..');
  const r = checkPack(path.join(repo, 'packs', 'htn'), { emrDir: null });
  assert.deepStrictEqual(r.faults, []);
  const cli = spawnSync(process.execPath, [path.join(repo, 'scripts', 'check-pack.js'), '--all'], { encoding: 'utf8', env: { ...process.env, EMR_DIR: '' } });
  assert.strictEqual(cli.status, 0, cli.stdout + cli.stderr); assert.match(cli.stdout, /^ok .*packs[\\/]htn/m);
});

test('the HTN (S12.11c) pack names a missing generator when the block is removed from the module or the profile', () => {
  const repo = path.join(__dirname, '..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'htnreal-'));
  for (const x of ['install-list.json', 'fhir', 'artefacts', 'encyclopedia', 'packs']) fs.cpSync(path.join(repo, x), path.join(root, x), { recursive: true });
  const dir = path.join(root, 'packs', 'htn');
  assert.deepStrictEqual(checkPack(dir, { root, emrDir: null }).faults, []);
  for (const [file, label] of [['fhir/cohort/modules/htn.json', 'cohortModules'], ['fhir/case/profiles/htn.json', 'caseProfiles']]) {
    const f = path.join(root, file), orig = fs.readFileSync(f, 'utf8'), body = JSON.parse(orig); delete body.generator;
    const text = JSON.stringify(body, null, 2); fs.writeFileSync(f, text);
    const ilf = path.join(root, 'install-list.json'), pkf = path.join(dir, 'pack.json'), ilo = fs.readFileSync(ilf, 'utf8'), pko = fs.readFileSync(pkf, 'utf8');   // as a re-release: new checksum in both
    const il = JSON.parse(ilo), pk = JSON.parse(pko), e = il.entries.find(x => x.path === file); e.checksum = sha(text); pk.parts[label][0].checksum = sha(text);
    write(ilf, il); write(pkf, pk);
    const m = msgs(checkPack(dir, { root, emrDir: null }));
    assert.match(m, new RegExp(`parts\\.${label}: htn: has no \`generator\` block`)); assert.doesNotMatch(m, /checksum/);
    fs.writeFileSync(f, orig); fs.writeFileSync(ilf, ilo); fs.writeFileSync(pkf, pko);
  }
});

// ---- S12.06c: a released VCF form is a pack part (whole-number version) ----
test('the HTN pack lists the released VCF form blood-pressure 1 and passes; a changed checksum or a wrong version is named', () => {
  const repo = path.join(__dirname, '..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'htnform-'));
  for (const x of ['install-list.json', 'fhir', 'artefacts', 'encyclopedia', 'packs']) fs.cpSync(path.join(repo, x), path.join(root, x), { recursive: true });
  const dir = path.join(root, 'packs', 'htn'), pkf = path.join(dir, 'pack.json'), orig = fs.readFileSync(pkf, 'utf8');
  const pk = JSON.parse(orig);
  assert.deepStrictEqual(pk.parts.forms.map(f => `${f.id}@${f.version}`), ['blood-pressure@1']);
  assert.deepStrictEqual(checkPack(dir, { root, emrDir: null }).faults, []);
  pk.parts.forms[0].checksum = sha('changed'); write(pkf, pk);
  assert.match(msgs(checkPack(dir, { root, emrDir: null })), /parts\.forms: blood-pressure.*checksum/);
  pk.parts.forms[0].checksum = JSON.parse(orig).parts.forms[0].checksum; pk.parts.forms[0].version = '2'; write(pkf, pk);
  assert.match(msgs(checkPack(dir, { root, emrDir: null })), /parts\.forms: blood-pressure/);
});

test('the DM2 (S12.06c2) pack in packs/ passes, with the released hba1c form as a part, and --all finds it', () => {
  const repo = path.join(__dirname, '..');
  const r = checkPack(path.join(repo, 'packs', 'dm2'), { emrDir: null });
  assert.deepStrictEqual(r.faults, []);
  const pack = JSON.parse(fs.readFileSync(path.join(repo, 'packs', 'dm2', 'pack.json'), 'utf8'));
  assert.deepStrictEqual(pack.parts.forms.map(f => `${f.id}@${f.version}`), ['hba1c@1']);
  assert.strictEqual(pack.status, 'draft');
  const cli = spawnSync(process.execPath, [path.join(repo, 'scripts', 'check-pack.js'), '--all'], { encoding: 'utf8', env: { ...process.env, EMR_DIR: '' } });
  assert.strictEqual(cli.status, 0, cli.stdout + cli.stderr); assert.match(cli.stdout, /^ok .*packs[\\/]dm2/m);
});

test('the DM2 pack names its relation end when the released hba1c form is dropped from the pack', () => {
  const repo = path.join(__dirname, '..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'dm2form-'));
  for (const x of ['install-list.json', 'fhir', 'artefacts', 'encyclopedia', 'packs']) fs.cpSync(path.join(repo, x), path.join(root, x), { recursive: true });
  const dir = path.join(root, 'packs', 'dm2'), pkf = path.join(dir, 'pack.json'), pk = JSON.parse(fs.readFileSync(pkf, 'utf8'));
  assert.deepStrictEqual(checkPack(dir, { root, emrDir: null }).faults, []);
  pk.parts.forms = []; write(pkf, pk);
  assert.match(msgs(checkPack(dir, { root, emrDir: null })), /hba1c/);
});

test('the fever (S12.12c) pack in packs/ passes, lists the Case fever pathway and profile and the released body-temperature form, and --all finds it', () => {
  const repo = path.join(__dirname, '..');
  assert.deepStrictEqual(checkPack(path.join(repo, 'packs', 'fever'), { emrDir: null }).faults, []);
  const pack = JSON.parse(fs.readFileSync(path.join(repo, 'packs', 'fever', 'pack.json'), 'utf8'));
  assert.deepStrictEqual(pack.parts.forms.map(f => `${f.id}@${f.version}`), ['body-temperature@1']);
  assert.deepStrictEqual(pack.parts.caseProfiles.map(f => f.id), ['fever']);
  assert.ok(pack.parts.pathways.some(f => f.id === 'fever'));
  assert.strictEqual(pack.status, 'draft');
  const cli = spawnSync(process.execPath, [path.join(repo, 'scripts', 'check-pack.js'), '--all'], { encoding: 'utf8', env: { ...process.env, EMR_DIR: '' } });
  assert.strictEqual(cli.status, 0, cli.stdout + cli.stderr); assert.match(cli.stdout, /^ok .*packs[\\/]fever/m);
});

test('the fever pack names its generator carrier when the Case fever profile is dropped from the pack', () => {
  const repo = path.join(__dirname, '..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'feverprof-'));
  for (const x of ['install-list.json', 'fhir', 'artefacts', 'encyclopedia', 'packs']) fs.cpSync(path.join(repo, x), path.join(root, x), { recursive: true });
  const dir = path.join(root, 'packs', 'fever'), pkf = path.join(dir, 'pack.json'), pk = JSON.parse(fs.readFileSync(pkf, 'utf8'));
  assert.deepStrictEqual(checkPack(dir, { root, emrDir: null }).faults, []);
  pk.parts.caseProfiles = []; write(pkf, pk);
  assert.match(msgs(checkPack(dir, { root, emrDir: null })), /synthetic data generator/);
});

test('the snake bite (S12.13c) pack in packs/ passes, lists the draft clotting time form and the Case profile, and --all finds it', () => {
  const repo = path.join(__dirname, '..');
  assert.deepStrictEqual(checkPack(path.join(repo, 'packs', 'snake-bite'), { emrDir: null }).faults, []);
  const pack = JSON.parse(fs.readFileSync(path.join(repo, 'packs', 'snake-bite', 'pack.json'), 'utf8'));
  assert.deepStrictEqual(pack.parts.forms.map(f => `${f.id}@${f.version}`), ['snake-wbct@0.1.0']);
  assert.deepStrictEqual(pack.parts.caseProfiles.map(f => f.id), ['snake-bite']);
  assert.ok(pack.parts.pathways.some(f => f.id === 'snake-bite'));
  assert.strictEqual(pack.status, 'draft');   // a draft form keeps the pack draft (S12.06c)
  const cli = spawnSync(process.execPath, [path.join(repo, 'scripts', 'check-pack.js'), '--all'], { encoding: 'utf8', env: { ...process.env, EMR_DIR: '' } });
  assert.strictEqual(cli.status, 0, cli.stdout + cli.stderr); assert.match(cli.stdout, /^ok .*packs[\\/]snake-bite/m);
});

test('the snake bite pack names its generator carrier when the Case profile is dropped from the pack', () => {
  const repo = path.join(__dirname, '..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'snakeprof-'));
  for (const x of ['install-list.json', 'fhir', 'artefacts', 'encyclopedia', 'packs']) fs.cpSync(path.join(repo, x), path.join(root, x), { recursive: true });
  const dir = path.join(root, 'packs', 'snake-bite'), pkf = path.join(dir, 'pack.json'), pk = JSON.parse(fs.readFileSync(pkf, 'utf8'));
  assert.deepStrictEqual(checkPack(dir, { root, emrDir: null }).faults, []);
  pk.parts.caseProfiles = []; write(pkf, pk);
  assert.match(msgs(checkPack(dir, { root, emrDir: null })), /synthetic data generator/);
});
