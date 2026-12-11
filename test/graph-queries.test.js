'use strict';
// S7.04d (encyclopedia 3.4): graph queries on the S7.04c relations.
const test = require('node:test');
const assert = require('node:assert');
const { load, buildGraph, fromElement, fromDisease, fromAvailable } = require('../scripts/graph-queries');

const g = buildGraph(load());
const D = { includeDraft: true };
const SN = 'http://snomed.info/sct', LO = 'http://loinc.org';

test('bottom-up: type 2 diabetes points at HbA1c, blood pressure, BMI, the dm pathway and the slice elements (S7.10a5); HbA1c is pointed at by diabetes and hypertension', () => {
  const dm = fromElement(g, 'dm.type-2-diabetes', D);
  assert.deepStrictEqual(dm.outgoing.map(r => r.to).sort(), ['element:ckd.creatinine', 'element:ckd.egfr', 'element:ckd.urine-albumin-creatinine-ratio', 'element:core.blood-pressure', 'element:core.body-mass-index', 'element:dm.fasting-glucose', 'element:dm.hba1c', 'element:dm.ldl-cholesterol', 'element:dm.plasma-glucose', 'element:dm.total-cholesterol', 'pathway:dm']);
  const a1c = fromElement(g, 'dm.hba1c', D);
  assert.deepStrictEqual(a1c.incoming.map(r => r.from).sort(), ['element:dm.type-2-diabetes', 'element:htn.hypertension']);
  assert.ok(a1c.outgoing.some(r => r.relationType === 'measuredBy' && r.to === 'form:hba1c'));
  assert.strictEqual(fromElement(g, 'no.such', D).found, false);
});

test('top-down: from hypertension, signals reach blood pressure, HbA1c and BMI; the form is reached through HbA1c', () => {
  const r = fromDisease(g, 'htn.hypertension', D);
  const to = r.reached.map(x => x.to);
  for (const t of ['element:core.blood-pressure', 'element:dm.hba1c', 'element:core.body-mass-index']) assert.ok(to.includes(t), t);
  const form = r.reached.find(x => x.to === 'form:hba1c');
  assert.strictEqual(form.depth, 2);
  assert.strictEqual(form.path.length, 2);
  assert.strictEqual(fromDisease(g, 'core.body-temperature', D).notCondition, true);
  assert.ok(fromDisease(g, 'htn.hypertension', { ...D, depth: 1 }).reached.every(x => x.depth === 1));
});

test('context-driven: a patient with type 2 diabetes and a body temperature gets the missing elements, not the ones already there', () => {
  const r = fromAvailable(g, [{ system: SN, code: '44054006' }, { system: LO, code: '8310-5' }, { system: LO, code: '99999-9' }], D);
  assert.deepStrictEqual(r.matched, ['core.body-temperature', 'dm.type-2-diabetes']);
  assert.deepStrictEqual(r.unmatched, [{ system: LO, code: '99999-9' }]);
  assert.deepStrictEqual(r.suggestions.map(s => s.element), ['ckd.creatinine', 'ckd.egfr', 'ckd.urine-albumin-creatinine-ratio', 'core.blood-pressure', 'core.body-mass-index', 'dm.fasting-glucose', 'dm.hba1c', 'dm.ldl-cholesterol', 'dm.plasma-glucose', 'dm.total-cholesterol']);
  assert.strictEqual(r.anyDraft, true);
  // HbA1c already available -> not suggested again
  const r2 = fromAvailable(g, [{ system: SN, code: '44054006' }, { system: LO, code: '4548-4' }], D);
  assert.ok(!r2.suggestions.some(s => s.element === 'dm.hba1c'));
  // fever suggests a temperature, and a fever patient with a temperature gets nothing
  assert.deepStrictEqual(fromAvailable(g, [{ system: SN, code: '386661006' }], D).suggestions.map(s => s.element), ['core.body-temperature']);
  assert.deepStrictEqual(fromAvailable(g, [{ system: SN, code: '386661006' }, { system: LO, code: '8310-5' }], D).suggestions, []);
});

test('draft relations are left out unless asked, and a wrong system does not match', () => {
  assert.deepStrictEqual(fromAvailable(g, [{ system: SN, code: '44054006' }]).suggestions, []);
  assert.deepStrictEqual(fromElement(g, 'dm.type-2-diabetes').outgoing, []);
  assert.deepStrictEqual(fromDisease(g, 'htn.hypertension').reached, []);
  assert.deepStrictEqual(fromAvailable(g, [{ system: LO, code: '44054006' }], D).matched, []);
  assert.deepStrictEqual(fromAvailable(g, null, D).matched, []);
});

test('the same input gives the same answer, and the graph is not changed by a query', () => {
  const a = JSON.stringify(fromAvailable(g, [{ system: SN, code: '38341003' }], D));
  const n = g.relations.length;
  fromDisease(g, 'dm.type-2-diabetes', D);
  assert.strictEqual(JSON.stringify(fromAvailable(g, [{ system: SN, code: '38341003' }], D)), a);
  assert.strictEqual(g.relations.length, n);
});
