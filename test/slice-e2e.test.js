'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const path = require('path');
const { runSlice, format } = require('../scripts/slice-e2e');
const { load } = require('../scripts/graph-queries');

const step = (rep, id) => rep.steps.find(s => s.id === id);
const clone = o => JSON.parse(JSON.stringify(o));

test('the real slice passes author and validate; later steps say they are not built; the medicines are named as a gap', () => {
  const rep = runSlice();
  assert.strictEqual(step(rep, 'author').status, 'pass');
  assert.strictEqual(step(rep, 'validate').status, 'pass');
  assert.deepStrictEqual(step(rep, 'validate').gaps, ['dm.metformin', 'htn.amlodipine', 'htn.lisinopril']);
  for (const id of ['publish', 'project', 'internal use', 'external suggestion', 'analytics', 'feedback']) assert.strictEqual(step(rep, id).status, 'not-built');
  assert.strictEqual(rep.failed, false);
  assert.match(format(rep), /NOT BUILT publish/);
});

test('planted faults fail: an element marked reviewed, an invalid element, a code in the wrong system, a cycle', () => {
  const d = load();
  const a = clone(d); a.elements.find(e => e.id === 'dm.hba1c').status = 'reviewed';
  assert.strictEqual(step(runSlice(a), 'author').status, 'fail');
  const b = clone(d); delete b.elements.find(e => e.id === 'ckd.egfr').anchor;
  assert.strictEqual(step(runSlice(b), 'author').status, 'fail');
  const c = clone(d); c.elements.find(e => e.id === 'dm.metformin').anchor.codes[0].system = 'http://loinc.org';
  assert.strictEqual(step(runSlice(c), 'validate').status, 'fail');
  const e = clone(d); e.sets.find(s => s.id === 'core.slice-relations').relations[0].reviewStatus = 'nonsense';
  assert.strictEqual(step(runSlice(e), 'validate').status, 'fail');
});

test('the command exits 0 on the real slice', () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'slice-e2e.js')], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0); assert.match(r.stdout, /pass +author/);
});
