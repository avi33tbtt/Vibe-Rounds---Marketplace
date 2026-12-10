'use strict';
// Encyclopedia chunk 4.6: review status, provenance and license across all artifact types. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { checkGovernance } = require('../scripts/check-governance');

const root = path.join(__dirname, '..');
const real = () => JSON.parse(fs.readFileSync(path.join(root, 'encyclopedia', 'index.json'), 'utf8')).entries;
const readReal = p => fs.readFileSync(path.join(root, p), 'utf8');
const entry = { id: 'a.x', type: 'form', version: '0.1.0', status: 'draft', path: 'p.json' };
const doc = (o = {}) => ({ id: 'a.x', type: 'form', version: '0.1.0', status: 'draft', governance: { provenance: 'written by Claude', license: 'CC0' }, ...o });
const run = (d, e = entry) => checkGovernance([e], () => JSON.stringify(d));
const rules = r => [...r.errors, ...r.warnings].map(x => x.rule).sort();

test('the real encyclopedia has no errors and every type is counted', () => {
  const r = checkGovernance(real(), readReal);
  assert.deepStrictEqual(r.errors, []);
  assert.strictEqual(Object.keys(r.summary).length, 8);
});

test('missing governance, empty provenance and a missing license are each an error', () => {
  assert.deepStrictEqual(rules(run(doc({ governance: undefined }))), ['governance']);
  assert.deepStrictEqual(rules(run(doc({ governance: { provenance: ' ', license: 'CC0' } }))), ['governance']);
  assert.deepStrictEqual(rules(run(doc({ governance: { provenance: 'x' } }))), ['governance']);
});

test('a terminology record keeps its license in license.note and passes; an empty note fails', () => {
  const t = { type: 'terminology-reference', license: { redistributed: false, note: 'summary' }, governance: { provenance: 'x', reviewStatus: 'draft' } };
  assert.deepStrictEqual(rules(run(doc(t), { ...entry, type: 'terminology-reference' })), []);
  t.license.note = '';
  assert.deepStrictEqual(rules(run(doc(t), { ...entry, type: 'terminology-reference' })), ['governance']);
});

test('reviewed without a reviewer, and a draft with one, are errors; a reviewed one with a name passes', () => {
  const g = (extra, status) => doc({ status, governance: { provenance: 'x', license: 'y', ...extra } });
  assert.deepStrictEqual(rules(run(g({}, 'reviewed'), { ...entry, status: 'reviewed' })), ['reviewer']);
  assert.deepStrictEqual(rules(run(g({ reviewer: 'Dr A' }, 'draft'))), ['reviewer']);
  assert.deepStrictEqual(rules(run(g({ reviewer: 'Dr A' }, 'reviewed'), { ...entry, status: 'reviewed' })), []);
});

test('index and file must agree; an unknown status and a reviewStatus that disagrees with status are errors', () => {
  assert.deepStrictEqual(rules(run(doc({ status: 'reviewed', governance: { provenance: 'x', license: 'y', reviewer: 'A' } }))), ['index']);
  assert.ok(rules(run(doc({ status: 'final' }), { ...entry, status: 'final' })).includes('status'));
  assert.deepStrictEqual(rules(run(doc({ governance: { provenance: 'x', license: 'y', reviewStatus: 'reviewed', reviewer: 'A' } }))).sort(), ['review-state', 'reviewer']);
});

test('an unreadable file is an error; a draft relation inside a reviewed set is a warning', () => {
  assert.deepStrictEqual(rules(checkGovernance([entry], () => { throw new Error('gone'); })), ['file']);
  const d = doc({ status: 'reviewed', governance: { provenance: 'x', license: 'y', reviewer: 'A' }, relations: [{ reviewStatus: 'draft' }] });
  assert.deepStrictEqual(rules(run(d, { ...entry, status: 'reviewed' })), ['unreviewed']);
});

test('the command runs clean on the real content', () => {
  const r = spawnSync(process.execPath, [path.join(root, 'scripts', 'check-governance.js'), '--strict'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /0 errors, 0 warnings/);
});
