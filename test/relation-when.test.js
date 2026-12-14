'use strict';
// S5.09b: the optional `when` on a signals relation (VCF's closed grammar, restated). PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { validateRelationSet } = require('../scripts/relation-schema');
const { checkRelations, load: load_all } = require('../scripts/check-relations');

const dir = path.join(__dirname, '..', 'encyclopedia', 'relation-set');
const load = id => JSON.parse(fs.readFileSync(path.join(dir, id, '0.1.0.json'), 'utf8'));
const clone = o => JSON.parse(JSON.stringify(o));
const errs = s => validateRelationSet(s).errors.join(' | ');
const withWhen = (when, type = 'signals') => { const s = clone(load('core.fever-relations')); const r = s.relations.find(x => x.relationType === type); r.when = when; return s; };
const LOINC = 'http://loinc.org|8310-5';

test('the two sets moved from VCF carry the same conditions VCF held, and stay draft', () => {
  const fever = load('core.fever-relations'), dm = load('dm.hba1c-relations');
  assert.deepStrictEqual(validateRelationSet(fever).errors, []);
  assert.deepStrictEqual(validateRelationSet(dm).errors, []);
  assert.deepStrictEqual(fever.relations.find(r => r.id === 'fever-signals-body-temperature').when,
    { all: [{ not: { op: 'form-completed', formId: 'body-temperature', withinDays: 7 } }, { not: { op: 'recency', concept: LOINC, state: 'within', days: 7 } }] });
  assert.deepStrictEqual(dm.relations.find(r => r.id === 'type-2-diabetes-signals-hba1c').when,
    { all: [{ not: { op: 'form-completed', formId: 'hba1c', withinDays: 90 } }, { not: { op: 'recency', concept: 'http://loinc.org|4548-4', state: 'within', days: 90 } }] });
  for (const s of [fever, dm]) { assert.strictEqual(s.status, 'draft'); assert.ok(s.relations.every(r => r.reviewStatus === 'draft' && !('reviewer' in r))); }
});

test('well-formed conditions are accepted: any, nested not, both leaves', () => {
  assert.deepStrictEqual(validateRelationSet(withWhen({ any: [{ op: 'recency', concept: LOINC, state: 'older-than', days: 3650 }, { not: { op: 'form-completed', formId: 'x1', withinDays: 1 } }] })).errors, []);
});

test('planted faults are refused: text, code keys, unknown leaf, bad system, bad days, extra field, wrong relation type, too deep or large', () => {
  const bad = (when, re, type) => assert.match(errs(withWhen(when, type)), re, JSON.stringify(when));
  bad('recency(8310-5) > 7', /must be an object/);
  bad({ op: 'recency', concept: LOINC, state: 'within', days: 7, script: 'alert(1)' }, /script: is not allowed/);
  bad({ op: 'present', concept: LOINC }, /op: must be recency, form-completed or value/);
  bad({ op: 'recency', concept: 'http://example.org|1', state: 'within', days: 7 }, /concept: must be/);
  bad({ op: 'recency', concept: '8310-5', state: 'within', days: 7 }, /concept: must be/);
  bad({ op: 'recency', concept: LOINC, state: 'recent', days: 7 }, /state: must be within or older-than/);
  bad({ op: 'recency', concept: LOINC, state: 'within', days: 0 }, /days: must be a whole number/);
  bad({ op: 'recency', concept: LOINC, state: 'within', days: 4000 }, /days: must be a whole number/);
  bad({ op: 'form-completed', formId: 'Hba1c', withinDays: 7 }, /formId: must be a form id/);
  bad({ op: 'form-completed', formId: 'x', withinDays: 1.5 }, /withinDays: must be a whole number/);
  bad({ all: [], any: [] }, /exactly one of/);
  bad({ all: [] }, /list of 1 to 10/);
  bad({ op: 'recency', all: [] }, /is not allowed here/);
  let deep = { op: 'form-completed', formId: 'x', withinDays: 1 }; for (let i = 0; i < 5; i++) deep = { not: deep };
  bad(deep, /nest at most 4/);
  bad({ all: Array.from({ length: 10 }, () => ({ all: Array.from({ length: 3 }, () => ({ op: 'form-completed', formId: 'x', withinDays: 1 })) })) }, /at most 20 parts/);
  bad({ op: 'form-completed', formId: 'x', withinDays: 1 }, /only a signals relation has a when/, 'measuredBy');
});

// S20.04b: a value against a limit with a unit. The cases are VCF's leaf shape; the unit must be the element's.
const limit = (over = {}) => ({ op: 'value', concept: 'http://loinc.org|4548-4', cmp: 'gt', value: 9, unit: '%', ...over });

test('value condition: every comparison is accepted, also inside combinators', () => {
  for (const cmp of ['lt', 'lte', 'gt', 'gte', 'eq', 'ne']) assert.deepStrictEqual(validateRelationSet(withWhen(limit({ cmp }))).errors, [], cmp);
  assert.deepStrictEqual(validateRelationSet(withWhen({ all: [limit({ value: 6.5 }), { not: limit({ cmp: 'gte', value: 14 }) }] })).errors, []);
});

test('value condition: bad system, comparison, limit, unit and missing or extra fields are refused', () => {
  const bad = (when, re) => assert.match(errs(withWhen(when)), re, JSON.stringify(when));
  bad(limit({ concept: 'http://snomed.info/sct|44054006' }), /concept: must be "http:\/\/loinc.org/);
  bad(limit({ cmp: '>' }), /cmp: must be one of/);
  bad(limit({ value: '9' }), /value: must be a number/);
  bad(limit({ value: 2e9 }), /value: must be a number/);
  bad(limit({ unit: '' }), /unit: must be a unit/);
  const { unit, ...noUnit } = limit();
  bad(noUnit, /unit: is required/);
  bad(limit({ script: 'x' }), /script: is not allowed/);
});

test('value condition: check-relations refuses a unit that is not the element unit', () => {
  const data = load_all();
  const run = when => checkRelations({ ...data, sets: [{ file: 'a.json', set: withWhen(when) }] });
  assert.deepStrictEqual(run(limit()).errors, []);
  assert.match(run(limit({ unit: 'mmol/mol' })).errors.join(' | '), /wrong unit "mmol\/mol".*element uses "%"/);
  assert.match(run({ not: limit({ unit: 'mg/dL' }) }).errors.join(' | '), /wrong unit/);
  const none = run(limit({ concept: 'http://loinc.org|0000-0' }));
  assert.deepStrictEqual(none.errors, []);
  assert.match(none.warnings.join(' | '), /cannot be checked/);
});
