'use strict';
// Encyclopedia chunk 7.3: the shared analytics-spec reader (S7.09d). PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const { readSpec, checkAvailable, loadSpecs } = require('../scripts/analytics-spec-reader');
const { load } = require('../scripts/graph-queries');

const { elements } = load();
const spec = loadSpecs().find(s => s.id === 'dm.hba1c-recency');
const clone = () => JSON.parse(JSON.stringify(spec));

test('the real spec reads into a plan with codes from its elements', () => {
  const r = readSpec(spec, elements, { app: 'case' });
  assert.strictEqual(r.ok, true); assert.strictEqual(r.draft, true);
  assert.deepStrictEqual(r.plan.measure, { kind: 'days-since-last', label: 'Days since the last HbA1c', input: 'hba1c' });
  const m = r.plan.inputs.find(i => i.id === 'hba1c');
  assert.deepStrictEqual([m.role, m.element, m.valueType, m.unit, m.codes], ['measure', 'dm.hba1c', 'quantity', '%', [{ system: 'http://loinc.org', code: '4548-4' }]]);
  assert.strictEqual(readSpec(spec, elements, { app: 'cohort' }).ok, true);
});

test('a spec for another app, a broken spec and a spec that does not fit its element are refused with a reason', () => {
  const only = clone(); only.apps = ['cohort'];
  const n = readSpec(only, elements, { app: 'case' }); assert.deepStrictEqual([n.ok, n.reason], [false, 'not-for-app']);
  const bad = clone(); delete bad.measure; const b = readSpec(bad, elements); assert.deepStrictEqual([b.ok, b.reason], [false, 'invalid']); assert.ok(b.problems.length);
  const q = clone(); q.measure = { kind: 'latest-value', input: 'hba1c', label: 'x' }; q.inputs[0].elementId = 'dm.type-2-diabetes'; q.dependencies = [q.dependencies[1], q.dependencies[1]];
  assert.strictEqual(readSpec(q, elements).ok, false);
  const miss = clone(); miss.dependencies[0].version = '9.9.9'; const e = readSpec(miss, elements); assert.deepStrictEqual([e.ok, e.reason], [false, 'bad-elements']);
  assert.strictEqual(readSpec(null, elements).reason, 'invalid');
});

test('availability: ready, partial (no group-by) and missing (no measure); codes by anchor, then crosswalk', () => {
  const plan = readSpec(spec, elements).plan;
  const L = { system: 'loinc', code: '4548-4' }, S = { system: 'snomed', code: '44054006' }, I = { system: 'icd-10', code: 'E11' };
  assert.strictEqual(checkAvailable(plan, [L, S], { elements }).status, 'ready');
  const p = checkAvailable(plan, [L], { elements });
  assert.deepStrictEqual([p.status, p.inputs.map(i => i.state)], ['partial', ['available', 'missing']]);
  assert.strictEqual(checkAvailable(plan, [S], { elements }).status, 'missing');
  assert.strictEqual(checkAvailable(plan, [], { elements }).status, 'missing');
  assert.strictEqual(checkAvailable(plan, [{ system: 'x', code: '1' }], { elements }).status, 'missing');
  const c = checkAvailable(plan, [L, I], { elements }); assert.deepStrictEqual([c.status, c.inputs[1].via], ['ready', 'crosswalk']);
  assert.strictEqual(checkAvailable(plan, [L, I], { elements, reviewedOnly: true }).status, 'missing');   // every shipped element is still a draft, so reviewedOnly leaves nothing
});

test('loadSpecs finds the shipped specs; a folder without any gives none', () => {
  assert.ok(loadSpecs().length >= 1);
  assert.deepStrictEqual(loadSpecs(fs.mkdtempSync(path.join(os.tmpdir(), 'sp-'))), []);
});

test('command line: plan and availability; exit 1 for a refused spec, 2 for a bad file', () => {
  const run = (...a) => spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'analytics-spec-reader.js'), ...a], { encoding: 'utf8' });
  const f = path.join(__dirname, '..', 'encyclopedia', 'analytics-spec', 'dm.hba1c-recency', '0.1.0.json');
  const r = run(f, '--app', 'case', '--codes', 'loinc|4548-4'); assert.strictEqual(r.status, 0);
  assert.strictEqual(JSON.parse(r.stdout).available.status, 'partial');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-')), g = path.join(dir, 'x.json'); fs.writeFileSync(g, '{}');
  assert.strictEqual(run(g).status, 1); assert.strictEqual(run(path.join(dir, 'nope.json')).status, 2); assert.strictEqual(run().status, 2);
});
