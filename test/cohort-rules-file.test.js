'use strict';
// S34.08b: the Cohort rule pack as a second file (role disease-rules). PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const R = require('../scripts/cohort-rules-file');

const root = path.join(__dirname, '..');
const mods = path.join(root, 'fhir', 'cohort', 'modules');
const v1 = R.join('dm2', JSON.parse(fs.readFileSync(path.join(mods, 'dm2.json'), 'utf8')), fs.readFileSync(path.join(mods, 'rules', 'dm2.rules.json')));   // the split module as the version 1 shape
const copy = (o) => JSON.parse(JSON.stringify(o));

// version 1 module -> { body, pack bytes } (test helper; same split as the Cohort test)
function split(p) {
  const body = copy(p), id = `${p.key}.rules`;
  body.schema = R.BODY_V2;
  const pack = { schema: R.PACK_SCHEMA, id, version: p.version, status: p.status, thresholds: body.thresholds, windows: {}, dataEgress: 'none' };
  delete body.thresholds;
  (body.monitoring || []).forEach((m, i) => { pack.windows[`w${i}`] = m.windowDays; m.window = `w${i}`; delete m.windowDays; });
  if (body.control) { pack.bandLabels = body.control.bands; delete body.control.bands; }
  const bytes = Buffer.from(JSON.stringify(pack));
  body.rules = { id, version: p.version, checksum: R.checksum(bytes) };
  return { body, bytes };
}

test('a split module joins back to the same thresholds, windows and bands as the version 1 file', () => {
  const { body, bytes } = split(v1);
  const j = R.join('dm2', body, bytes);
  assert.deepStrictEqual(j.thresholds, v1.thresholds);
  assert.deepStrictEqual(j.monitoring, v1.monitoring);
  assert.deepStrictEqual(j.control.bands, v1.control.bands);
});

test('a version 1 module needs no pack; a stray pack for it is refused', () => {
  assert.strictEqual(R.needsPack(v1), false);
  assert.deepStrictEqual(R.check('dm2', v1, undefined), []);
  assert.match(R.check('dm2', v1, Buffer.from('{}'))[0], /not a version 2 body/);
});

test('a missing, changed or wrongly pinned pack is refused in words', () => {
  const { body, bytes } = split(v1);
  assert.match(R.check('dm2', body, undefined)[0], /is missing/);
  assert.match(R.check('dm2', body, Buffer.concat([bytes, Buffer.from(' ')]))[0], /differs from the checksum pinned/);
  const p2 = JSON.parse(bytes.toString('utf8')); p2.version = '9.9.9';
  const b2 = Buffer.from(JSON.stringify(p2)), body2 = { ...body, rules: { ...body.rules, checksum: R.checksum(b2) } };
  assert.match(R.check('dm2', body2, b2)[0], /id or version differs/);
});

test('the importer reader returns null for version 1 and the pack bytes for version 2', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'co-'));
  assert.strictEqual(R.readFromCheckout(dir, 'dm2', v1), null);
  const { body, bytes } = split(v1);
  assert.throws(() => R.readFromCheckout(dir, 'dm2', body), /is missing/);
  fs.mkdirSync(path.join(dir, 'disease-modules', 'rules'), { recursive: true });
  fs.writeFileSync(path.join(dir, R.sourceRel('dm2')), bytes);
  const r = R.readFromCheckout(dir, 'dm2', body);
  assert.strictEqual(r.path, 'disease-modules/rules/dm2.rules.json');
  assert.deepStrictEqual(r.bytes, bytes);
});

test('existing readers ignore the new role: the manifest files they pick are by role form, package or disease-module', () => {
  for (const f of ['build-catalog.js', 'build-install-list.js']) {
    const src = fs.readFileSync(path.join(root, 'scripts', f), 'utf8');
    assert.ok(!src.includes(R.ROLE), `${f} must not need to know the role`);
  }
  const src = fs.readFileSync(path.join(root, 'scripts', 'build-install-list.js'), 'utf8');
  assert.ok(src.includes("f.role !== 'form'"), 'install list picks form files by role');
});

test('the committed manifest carries the rule packs of the split modules (ckd, dm2, htn), pinned by their bodies', () => {
  const m = JSON.parse(fs.readFileSync(path.join(root, 'fhir', 'manifest.json'), 'utf8'));
  assert.deepStrictEqual(m.files.filter((f) => f.role === R.ROLE).map((f) => f.path), [R.destRel('ckd'), R.destRel('dm2'), R.destRel('htn')]);
  for (const key of ['ckd', 'dm2', 'htn']) {
    const body = JSON.parse(fs.readFileSync(path.join(mods, `${key}.json`), 'utf8'));
    assert.deepStrictEqual(R.check(key, body, fs.readFileSync(path.join(root, R.destRel(key)))), []);
  }
});
