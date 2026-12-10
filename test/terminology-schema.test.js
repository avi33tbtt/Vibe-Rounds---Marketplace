'use strict';
// Encyclopedia chunk 2.1: terminology reference records. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { validateTerminology } = require('../scripts/terminology-schema');

const dir = path.join(__dirname, '..', 'encyclopedia', 'terminology-reference');
const load = id => JSON.parse(fs.readFileSync(path.join(dir, id, '0.1.0.json'), 'utf8'));
const clone = o => JSON.parse(JSON.stringify(o));
const errs = r => validateTerminology(r).errors.join(' | ');

test('the four records are valid; SNOMED CT, LOINC and RxNorm are anchors and ICD-10 is crosswalk-only', () => {
  const ids = fs.readdirSync(dir).sort();
  assert.deepStrictEqual(ids, ['terminology.icd-10', 'terminology.loinc', 'terminology.rxnorm', 'terminology.snomed-ct']);
  const roles = {};
  for (const id of ids) { const r = load(id); assert.deepStrictEqual(validateTerminology(r).errors, [], id); roles[id] = r.role; assert.strictEqual(r.release, null, id + ': no real release is claimed'); assert.strictEqual(r.governance.reviewStatus, 'draft'); }
  assert.deepStrictEqual(roles, { 'terminology.icd-10': 'crosswalk-only', 'terminology.loinc': 'anchor', 'terminology.rxnorm': 'anchor', 'terminology.snomed-ct': 'anchor' });
});

test('planted faults are refused: redistributed content, a made-up review, unknown fields, a bad role or system', () => {
  const base = load('terminology.loinc');
  const t = (fn) => { const r = clone(base); fn(r); return errs(r); };
  assert.match(t(r => { r.license.redistributed = true; }), /license\.redistributed: must be false/);
  assert.match(t(r => { r.codes = [{ code: '1' }]; }), /codes: is not a field/);                     // no content lists
  assert.match(t(r => { r.governance.reviewStatus = 'reviewed'; }), /reviewer: must be non-empty text/);
  assert.match(t(r => { r.governance.reviewer = 'X'; }), /only a reviewed record has a reviewer/);
  assert.match(t(r => { r.status = 'reviewed'; }), /needs governance\.reviewStatus/);
  assert.match(t(r => { r.role = 'primary'; }), /role: must be one of/);
  assert.match(t(r => { r.system = 'loinc'; }), /system: must be the code system URI/);
  assert.match(t(r => { r.id = 'terminology.LOINC'; }), /id: must match/);
  assert.match(t(r => { delete r.license; }), /license: is required/);
  assert.match(t(r => { r.release = { version: '' }; }), /release\.version/);
  assert.deepStrictEqual(validateTerminology(null).ok, false);
  const ok = clone(base); ok.release = { version: '2.77', date: '2024-09-01' };            // a real release can be recorded when the owner loads one
  assert.deepStrictEqual(validateTerminology(ok).errors, []);
});
