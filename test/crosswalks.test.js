'use strict';
// Encyclopedia chunk 2.2: draft ICD-10 crosswalks for the vertical-slice condition elements. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { validateElement } = require('../scripts/element-schema');

const dir = path.join(__dirname, '..', 'encyclopedia');
const load = id => JSON.parse(fs.readFileSync(path.join(dir, 'encyclopedia-element', id, '0.1.0.json'), 'utf8'));
const SLICE = ['core.fever', 'core.body-temperature', 'dm.type-2-diabetes', 'dm.hba1c', 'htn.hypertension', 'core.blood-pressure', 'core.body-mass-index'];
const WANT = { 'dm.type-2-diabetes': ['E11'], 'htn.hypertension': ['I10', 'I11', 'I12', 'I13', 'I15'], 'core.fever': ['R50.9'] };

test('the three condition elements carry draft ICD-10 crosswalks and still validate', () => {
  const icd = JSON.parse(fs.readFileSync(path.join(dir, 'terminology-reference', 'terminology.icd-10', '0.1.0.json'), 'utf8'));
  for (const [id, codes] of Object.entries(WANT)) {
    const el = load(id);
    assert.deepStrictEqual(validateElement(el), { ok: true, errors: [] }, id);
    assert.strictEqual(el.kind === 'condition' || el.kind === 'observation', true);
    assert.deepStrictEqual(el.crosswalks.map(c => c.code), codes, id);
    for (const c of el.crosswalks) {
      assert.strictEqual(c.system, icd.system, 'same URI as the ICD-10 terminology record');
      assert.strictEqual(c.reviewStatus, 'draft');
      assert.ok(!('reviewer' in c));
      assert.ok(['equivalent', 'broader', 'narrower', 'related'].includes(c.mapType));
      assert.ok(c.sourceVersion.length > 0);
    }
    assert.ok(el.anchor.codes.every(a => !/icd/i.test(a.system)), 'ICD is never an anchor (D3)');
    assert.strictEqual(el.status, 'draft');
  }
});

test('observation elements have no ICD crosswalk, and no local code is invented', () => {
  for (const id of SLICE.filter(i => !WANT[i])) assert.ok(!load(id).crosswalks, id);
  for (const id of Object.keys(WANT)) assert.ok(load(id).crosswalks.every(c => /icd-10$/.test(c.system)), 'ICD-10 only: no local code exists for these elements');
});

test('planted faults: an ICD anchor, a reviewed crosswalk without a reviewer, a duplicate and a bad map type are refused', () => {
  const t = fn => { const el = JSON.parse(JSON.stringify(load('dm.type-2-diabetes'))); fn(el); return validateElement(el).errors.join(' | '); };
  assert.match(t(e => { e.crosswalks[0].reviewStatus = 'reviewed'; }), /reviewer/);
  assert.match(t(e => { e.crosswalks[0].mapType = 'same'; }), /mapType/);
  assert.match(t(e => { e.crosswalks.push({ ...e.crosswalks[0] }); }), /already an anchor code or crosswalk/);
  assert.match(t(e => { e.crosswalks[0].system = 'icd-10'; }), /system/);
  assert.match(t(e => { e.crosswalks[0].reviewer = 'X'; }), /draft crosswalk has no reviewer/);
});
