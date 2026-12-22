'use strict';
// S7.12b: install list from the manifest. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { run } = require('../scripts/build-install-list');

const root = path.join(__dirname, '..');
const copy = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'il-'));
  for (const p of ['fhir', 'artefacts', 'index.json', 'encyclopedia', 'slices', 'packs']) fs.cpSync(path.join(root, p), path.join(d, p), { recursive: true });
  return d;
};

test('the committed install-list.json is current and lists every manifest file once', () => {
  const r = run(root, true);
  assert.deepStrictEqual(r.problems, []);
  const m = JSON.parse(fs.readFileSync(path.join(root, 'fhir', 'manifest.json'), 'utf8'));
  assert.deepStrictEqual(r.list.entries.filter(e => e.path.startsWith('fhir/') && !e.path.startsWith('fhir/vcf/')).map(e => e.path).sort(), m.files.filter(f => f.role !== 'disease-rules').map(f => f.path).sort());   // a rule pack travels with its module, no entry of its own
});
test('every released pathway and analytics package of index.json is listed once, and no part', () => {
  const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  const want = index.entries.filter(e => ['pathway', 'analytics-package'].includes(e.type)).map(e => e.path).sort();
  const { entries } = run(root, true).list;
  assert.deepStrictEqual(entries.filter(e => e.path.startsWith('artefacts/')).map(e => e.path).sort(), want);
  assert.deepStrictEqual(entries.find(e => e.id === 'dm.glycaemic-monitoring-gap').dataNeeds, ['dm.glycaemic-monitoring.glu', 'dm.glycaemic-monitoring.hba1c']);
});
test('a missing install-list.json is reported by --check', () => {
  const d = copy();
  assert.ok(run(d, true).problems.some(p => /install-list\.json: missing/.test(p)));
});
test('a changed file is reported and nothing is written', () => {
  const d = copy();
  fs.appendFileSync(path.join(d, 'fhir', 'case', 'profiles', 'dm2.json'), ' ');
  const r = run(d, false);
  assert.ok(r.problems.some(p => /dm2\.json: checksum differs/.test(p)));
  assert.ok(!fs.existsSync(path.join(d, 'install-list.json')));
});
test('a missing file is reported', () => {
  const d = copy();
  fs.rmSync(path.join(d, 'fhir', 'cohort', 'modules', 'htn.json'));
  assert.ok(run(d, false).problems.some(p => /htn\.json: file is missing/.test(p)));
});
test('a stale list is reported by --check', () => {
  const d = copy();
  assert.deepStrictEqual(run(d, false).problems, []);
  const f = path.join(d, 'install-list.json');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('"starter"', '"draft"'));
  assert.ok(run(d, true).problems.some(p => /not current/.test(p)));
});
test('a changed artefact is reported', () => {
  const d = copy();
  fs.appendFileSync(path.join(d, 'artefacts', 'dm', '0.1.0.json'), ' ');
  assert.ok(run(d, false).problems.some(p => /dm\/0\.1\.0\.json: checksum differs from index\.json/.test(p)));
});
test('an index type without an install kind is reported', () => {
  const d = copy();
  const f = path.join(d, 'index.json');
  const index = JSON.parse(fs.readFileSync(f, 'utf8'));
  index.entries.find(e => e.type === 'element-group').type = 'rule-pack';
  fs.writeFileSync(f, JSON.stringify(index));
  assert.ok(run(d, false).problems.some(p => /"rule-pack" has no install kind/.test(p)));
});

// S7.12d: planted faults in the committed list, as CI runs it.
const built = () => { const d = copy(); assert.deepStrictEqual(run(d, false).problems, []); return d; };
const plant = (d, change) => {
  const f = path.join(d, 'install-list.json');
  const list = JSON.parse(fs.readFileSync(f, 'utf8'));
  change(list.entries[0], list);
  fs.writeFileSync(f, JSON.stringify(list, null, 2) + '\n');
  return run(d, true).problems.join('\n');
};
test('a listed path with no file fails --check', () => {
  assert.match(plant(built(), e => { e.path = 'fhir/none.json'; }), /file is missing: fhir\/none\.json/);
});
test('a wrong checksum in the list fails --check', () => {
  assert.match(plant(built(), e => { e.checksum = 'sha256:' + '0'.repeat(64); }), /wrong checksum/);
});
test('a missing slice fails --check', () => {
  assert.match(plant(built(), e => { e.slicePath = 'fhir/none.slice.json'; }), /slice is missing: fhir\/none\.slice\.json/);
});
test('a list that is not JSON, or has a bad shape, fails --check', () => {
  const d = built();
  assert.match(plant(d, (e, l) => { l.entries = 'x'; }), /list\.entries/);
  fs.writeFileSync(path.join(d, 'install-list.json'), '{');
  assert.match(run(d, true).problems.join('\n'), /is not JSON/);
});
test('CI runs the check', () => {
  assert.match(fs.readFileSync(path.join(root, '.github', 'workflows', 'ci.yml'), 'utf8'), /node scripts\/build-install-list\.js --check/);
});

test('S5.17b: every relation set of the encyclopedia is listed once for VCF with its checksum', () => {
  const idx = JSON.parse(fs.readFileSync(path.join(root, 'encyclopedia', 'index.json'), 'utf8'));
  const want = idx.entries.filter(e => e.type === 'relation-set');
  assert.ok(want.length >= 3);
  const got = run(root, true).list.entries.filter(e => e.kind === 'relation');
  assert.deepStrictEqual(got.map(e => e.path).sort(), want.map(e => e.path).sort());
  for (const w of want) assert.strictEqual(got.find(e => e.path === w.path).checksum, w.checksum);
  assert.ok(want.some(e => /^(core|dm)\./.test(e.id)) && got.every(e => e.fits.length === 1 && e.fits[0] === 'vcf'));
  assert.deepStrictEqual(got.find(e => e.id === 'core.fever-relations').dataNeeds, ['form:body-temperature', 'http://loinc.org|8310-5']);
  assert.deepStrictEqual(got.find(e => e.id === 'core.metabolic-risk-relations').dataNeeds, []);
});
test('S5.17b: a changed or missing relation set is reported', () => {
  const d = copy();
  const f = path.join(d, 'encyclopedia', 'relation-set', 'dm.hba1c-relations', '0.1.0.json');
  fs.appendFileSync(f, ' ');
  assert.ok(run(d, false).problems.some(p => /dm\.hba1c-relations.*checksum differs from encyclopedia\/index\.json/.test(p)));
  fs.rmSync(f);
  assert.ok(run(d, false).problems.some(p => /dm\.hba1c-relations.*file is missing/.test(p)));
});

test('S5.17c, S7.11b: no form or module link is listed for VCF; its only pathways are trajectory definitions', () => {
  const { entries } = run(root, true).list;
  const released = fs.existsSync(path.join(root, 'fhir', 'vcf'));
  // S7.07c: fhir/vcf/ holds the released VCF forms; each is listed once as kind `form`, fits vcf, status reviewed.
  assert.strictEqual(released, true);
  assert.deepStrictEqual(entries.filter(e => e.kind === 'form').map(e => e.id), ['blood-pressure', 'body-temperature', 'fasting-blood-sugar', 'hba1c', 'random-blood-sugar']);
  assert.ok(entries.filter(e => e.kind === 'form').every(e => e.fits.length === 1 && e.fits[0] === 'vcf' && e.status === 'reviewed' && e.path.startsWith('fhir/vcf/forms/')));
  assert.ok(entries.filter(e => e.kind === 'pathway' && e.fits.includes('vcf')).every(e => e.path.startsWith('encyclopedia/trajectory-definition/')));
  assert.deepStrictEqual(entries.filter(e => e.kind === 'module-link'), []);
  assert.ok(entries.filter(e => e.fits.includes('vcf')).every(e => ['relation', 'pathway', 'form', 'pack'].includes(e.kind)));
});

test('S7.09b1: every analytics spec of the encyclopedia is listed once for the apps it names, with its checksum and element needs', () => {
  const idx = JSON.parse(fs.readFileSync(path.join(root, 'encyclopedia', 'index.json'), 'utf8'));
  const want = idx.entries.filter(e => e.type === 'analytics-spec');
  assert.ok(want.length >= 1);
  const got = run(root, true).list.entries.filter(e => e.kind === 'analytics-spec');
  assert.deepStrictEqual(got.map(e => e.path).sort(), want.map(e => e.path).sort());
  for (const w of want) assert.strictEqual(got.find(e => e.path === w.path).checksum, w.checksum);
  const s = got.find(e => e.id === 'dm.hba1c-recency');
  assert.deepStrictEqual([s.fits, s.dataNeeds], [['case', 'cohort'], ['element:dm.hba1c', 'element:dm.type-2-diabetes']]);
  assert.ok(got.every(e => !e.fits.includes('vcf')));
});
test('S7.09b1: a changed or missing analytics spec is reported; vcf may not be named on one', () => {
  const d = copy();
  const f = path.join(d, 'encyclopedia', 'analytics-spec', 'dm.hba1c-recency', '0.1.0.json');
  fs.appendFileSync(f, ' ');
  assert.ok(run(d, false).problems.some(p => /encyclopedia\/analytics-spec\/dm\.hba1c-recency.*checksum differs from encyclopedia\/index\.json/.test(p)));
  fs.rmSync(f);
  assert.ok(run(d, false).problems.some(p => /dm\.hba1c-recency.*file is missing/.test(p)));
  const { validateInstallList } = require('../scripts/install-list-schema');
  const list = JSON.parse(fs.readFileSync(path.join(root, 'install-list.json'), 'utf8'));
  list.entries.find(e => e.kind === 'analytics-spec').fits = ['vcf'];
  assert.ok(validateInstallList(list).errors.some(x => /vcf installs only/.test(x)));
});

// S12.08a: disease packs are listed (kind pack, fits vcf), with the manifest's own status, and a bad pack is a problem, never an entry.
test('every pack folder is listed once as kind pack, fits vcf, with its manifest status and checksum', () => {
  const crypto = require('crypto');
  const { entries } = run(root, true).list;
  const packs = entries.filter(e => e.kind === 'pack');
  const folders = fs.readdirSync(path.join(root, 'packs'), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
  assert.deepStrictEqual(packs.map(e => e.id).sort(), folders);
  for (const e of packs) {
    const buf = fs.readFileSync(path.join(root, e.path));
    const m = JSON.parse(buf);
    assert.strictEqual(e.path, `packs/${m.id}/pack.json`);
    assert.deepStrictEqual([e.version, e.status, e.title, e.fits, e.dataNeeds], [m.version, m.status, m.name, ['vcf'], []]);
    assert.strictEqual(e.checksum, `sha256:${crypto.createHash('sha256').update(buf).digest('hex')}`);
  }
});
test('a pack whose manifest fails its schema, is not JSON, or sits in the wrong folder is a problem and is not listed', () => {
  const edit = (f) => { const d = copy(); const file = path.join(d, 'packs', 'ckd', 'pack.json'); f(d, file, JSON.parse(fs.readFileSync(file, 'utf8'))); return run(d, false); };
  let r = edit((d, file, m) => { m.status = 'finished'; fs.writeFileSync(file, JSON.stringify(m)); });
  assert.ok(r.problems.some(p => /packs\/ckd\/pack\.json: pack\.status/.test(p)), r.problems.join('\n'));
  assert.ok(!r.list.entries.some(e => e.kind === 'pack' && e.id === 'ckd'));
  r = edit((d, file) => fs.writeFileSync(file, '{ not json'));
  assert.ok(r.problems.some(p => /pack\.json: is not JSON/.test(p)));
  r = edit((d, file, m) => { fs.cpSync(path.join(d, 'packs', 'ckd'), path.join(d, 'packs', 'kidney'), { recursive: true }); fs.rmSync(path.join(d, 'packs', 'ckd'), { recursive: true }); });
  assert.ok(r.problems.some(p => /folder must be named by the pack id "ckd"/.test(p)));
});
test('a changed pack manifest makes --check say the list is not current and the checksum wrong', () => {
  const d = copy();
  const file = path.join(d, 'packs', 'ckd', 'pack.json');
  fs.copyFileSync(path.join(root, 'install-list.json'), path.join(d, 'install-list.json'));
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), summary: 'changed after listing' }, null, 2) + '\n');
  const r = run(d, true);
  assert.ok(r.problems.some(p => /not current/.test(p)));
  assert.ok(r.problems.some(p => /ckd: wrong checksum: packs\/ckd\/pack\.json/.test(p)), r.problems.join('\n'));
});
test('a changed rule pack is reported (S34.08d3)', () => {
  const d = copy();
  fs.appendFileSync(path.join(d, 'fhir', 'cohort', 'modules', 'rules', 'dm2.rules.json'), ' ');
  assert.ok(run(d, false).problems.some(p => /dm2\.rules\.json: checksum differs/.test(p)));
});
