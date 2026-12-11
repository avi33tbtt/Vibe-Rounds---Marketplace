'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { runSlice, format } = require('../scripts/slice-e2e');
const { load } = require('../scripts/graph-queries');

const step = (rep, id) => rep.steps.find(s => s.id === id);
const clone = o => JSON.parse(JSON.stringify(o));

test('the real slice passes author, validate and publish; project says NOT REAL (no validator jar); external suggestion and feedback say NOT REAL; the medicines are named as a gap', () => {
  const rep = runSlice();
  assert.strictEqual(step(rep, 'author').status, 'pass');
  assert.strictEqual(step(rep, 'validate').status, 'pass');
  assert.deepStrictEqual(step(rep, 'validate').gaps, ['dm.metformin', 'htn.amlodipine', 'htn.lisinopril']);
  assert.strictEqual(step(rep, 'publish').status, 'pass');
  assert.strictEqual(step(rep, 'project').status, 'not-real');
  assert.match(step(rep, 'project').lines.join('\n'), /NOT REAL: the HL7 validator was not run/);
  assert.strictEqual(step(rep, 'internal use').status, 'pass');
  assert.strictEqual(step(rep, 'external suggestion').status, 'not-real');
  assert.match(step(rep, 'external suggestion').lines.join('\n'), /NOT REAL: the EMR asking VCF/);
  assert.strictEqual(step(rep, 'analytics').status, 'pass');
  assert.strictEqual(step(rep, 'feedback').status, 'not-real');
  assert.deepStrictEqual(rep.notReal, ['project', 'external suggestion', 'feedback']);
  assert.deepStrictEqual(rep.notBuilt, []);
  assert.strictEqual(rep.failed, false);
  assert.match(format(rep), /Not real yet: project, external suggestion, feedback/);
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

const copyRepo = () => {
  const dst = fs.mkdtempSync(path.join(os.tmpdir(), 'slice-'));
  fs.cpSync(path.join(__dirname, '..'), dst, { recursive: true, filter: f => !/[\\/]\.git([\\/]|$)/.test(f) });
  return dst;
};

test('a stale index fails publish; a stale native package fails project (planted in a copy of the repo)', () => {
  const a = copyRepo();
  const f = path.join(a, 'encyclopedia', 'encyclopedia-element', 'ckd.egfr', '0.1.0.json');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('Estimated glomerular', 'Changed glomerular'));
  const ra = runSlice(load(), a);
  assert.strictEqual(step(ra, 'publish').status, 'fail');
  assert.strictEqual(ra.failed, true);
  const b = copyRepo();
  const n = path.join(b, 'encyclopedia', 'projections', 'native', 'package.json');
  fs.writeFileSync(n, fs.readFileSync(n, 'utf8').replace('Fasting plasma glucose', 'Fasting plasma glucose X'));
  assert.strictEqual(step(runSlice(load(), b), 'project').status, 'fail');
  fs.rmSync(a, { recursive: true, force: true }); fs.rmSync(b, { recursive: true, force: true });
});

test('internal use fails when a relation is removed; external suggestion fails when an element loses its code', () => {
  const d = load();
  const a = clone(d); const set = a.sets.find(x => x.id === 'core.slice-relations'); set.relations = set.relations.filter(r => r.to.id !== 'ckd.egfr');
  assert.strictEqual(step(runSlice(a), 'internal use').status, 'fail');
  const b = clone(d); b.elements.find(e => e.id === 'dm.ldl-cholesterol').anchor.codes = [];
  assert.strictEqual(step(runSlice(b), 'external suggestion').status, 'fail');
});

test('analytics fails when HbA1c loses its code or the spec is missing; feedback never passes', () => {
  const d = load();
  const a = clone(d); a.elements.find(e => e.id === 'dm.hba1c').anchor.codes = [];
  assert.strictEqual(step(runSlice(a), 'analytics').status, 'fail');
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'slice-empty-'));
  assert.strictEqual(step(runSlice(d, empty), 'analytics').status, 'fail');
  fs.rmSync(empty, { recursive: true, force: true });
  assert.strictEqual(step(runSlice(), 'feedback').status, 'not-real');
});
