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
// S25.04: a complete review record (named reviewer with role, date, scope)
const REC = { reviewer: { name: 'Dr A', role: 'nephrologist' }, reviewedOn: '2026-01-01', scope: 'whole item' };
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
  assert.deepStrictEqual(rules(run(g({ reviewedOn: '2026-01-01', scope: 's' }, 'reviewed'), { ...entry, status: 'reviewed' })), ['reviewer']);
  assert.deepStrictEqual(rules(run(g({ reviewer: 'Dr A' }, 'draft'))), ['reviewer']);
  assert.deepStrictEqual(rules(run(g(REC, 'reviewed'), { ...entry, status: 'reviewed' })), []);
});

test('index and file must agree; an unknown status and a reviewStatus that disagrees with status are errors', () => {
  assert.deepStrictEqual(rules(run(doc({ status: 'reviewed', governance: { provenance: 'x', license: 'y', ...REC } }))), ['index']);
  assert.ok(rules(run(doc({ status: 'final' }), { ...entry, status: 'final' })).includes('status'));
  assert.deepStrictEqual(rules(run(doc({ governance: { provenance: 'x', license: 'y', reviewStatus: 'reviewed', reviewer: 'A' } }))).sort(), ['review-state', 'reviewer']);
});

test('an unreadable file is an error; a draft relation inside a reviewed set is a warning', () => {
  assert.deepStrictEqual(rules(checkGovernance([entry], () => { throw new Error('gone'); })), ['file']);
  const d = doc({ status: 'reviewed', governance: { provenance: 'x', license: 'y', ...REC }, relations: [{ reviewStatus: 'draft' }] });
  assert.deepStrictEqual(rules(run(d, { ...entry, status: 'reviewed' })), ['unreviewed']);
});

test('the command runs clean on the real content', () => {
  const r = spawnSync(process.execPath, [path.join(root, 'scripts', 'check-governance.js'), '--strict'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /0 errors, 0 warnings/);
});

// S25.04 (W75): one planted fault of each kind fails; a complete record passes.
test('review record: a planted fault of each kind fails, a complete record passes', () => {
  const rev = (g, extra = {}, status = 'reviewed') => rules(run(doc({ status, governance: { provenance: 'x', license: 'y', ...g }, ...extra }), { ...entry, status }));
  assert.deepStrictEqual(rev(REC), []);
  assert.deepStrictEqual(rev({ ...REC, reviewer: undefined }), ['reviewer']);                         // no named reviewer
  assert.deepStrictEqual(rev({ ...REC, reviewer: 'Dr A' }), ['review-record']);                      // plain text: no role
  assert.deepStrictEqual(rev({ ...REC, reviewer: { name: 'Dr A' } }), ['review-record', 'reviewer']); // no role
  assert.deepStrictEqual(rev({ ...REC, reviewedOn: undefined }), ['review-record']);                 // no date
  assert.deepStrictEqual(rev({ ...REC, reviewedOn: '01/01/2026' }), ['review-record']);              // not a date
  assert.deepStrictEqual(rev({ ...REC, reviewedOn: '2999-01-01' }), ['review-record']);              // in the future
  assert.deepStrictEqual(rev({ ...REC, scope: undefined }), ['review-record']);                      // no scope
  assert.deepStrictEqual(rev({ ...REC, scope: ' ' }), ['review-record']);
  assert.deepStrictEqual(rev(REC, { origin: 'ai-draft' }), ['v2']);                                  // ai-draft never above draft
  assert.deepStrictEqual(rev({}, { origin: 'ai-draft' }, 'draft'), []);                              // an ai-draft that stays draft is fine
  assert.deepStrictEqual(rev({ reviewedOn: '2026-01-01' }, {}, 'draft'), ['review-record']);         // a draft carries no review record
  assert.deepStrictEqual(rev({ scope: 'x' }, {}, 'draft'), ['review-record']);
  assert.deepStrictEqual(rev({ ...REC, endorsedBy: [{ name: 'B', body: 'Society' }] }, {}, 'endorsed'), []);
  assert.deepStrictEqual(rev(REC, {}, 'endorsed'), ['endorsed']);                                    // endorsed needs endorsedBy
  assert.deepStrictEqual(rev({ ...REC, reviewer: undefined }, { technicalCheck: { tool: 'check-pack', version: '1', result: 'passed', at: '2026-01-01' } }), ['reviewer']);   // a passing technical check never makes it reviewed
});

test('the date rule uses the date given, so a past review stays valid', () => {
  const d = doc({ status: 'reviewed', governance: { provenance: 'x', license: 'y', ...REC, reviewedOn: '2026-06-01' } });
  assert.deepStrictEqual(checkGovernance([{ ...entry, status: 'reviewed' }], () => JSON.stringify(d), { now: new Date('2026-05-31T00:00:00Z') }).errors.map(x => x.rule), ['review-record']);
  assert.deepStrictEqual(checkGovernance([{ ...entry, status: 'reviewed' }], () => JSON.stringify(d), { now: new Date('2026-06-01T00:00:00Z') }).errors, []);
});

// S28.01 (W99): the same planted fault on an item file
test('an item file with an undefined runtime capability fails the check', () => {
  assert.deepStrictEqual(rules(run(doc({ runtime: { requires: ['rule-eval'] } }))), []);
  const r = run(doc({ runtime: { requires: ['teleport'] } }));
  assert.deepStrictEqual(rules(r), ['v2']);
  assert.match(r.errors[0].message, /"teleport" is not defined/);
});
