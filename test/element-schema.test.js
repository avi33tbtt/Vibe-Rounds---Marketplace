'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { validateElement } = require('../scripts/element-schema');

const example = () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'examples', 'synthetic-body-temperature.json'), 'utf8'));

test('the synthetic example is a valid element', () => {
  assert.deepStrictEqual(validateElement(example()), { ok: true, errors: [] });
});

test('a composite element may have no code, and a reviewed one names its reviewer', () => {
  const el = example();
  el.kind = 'composite'; delete el.value; el.anchor = { codes: [] };
  el.status = 'reviewed'; el.governance.reviewer = 'Synthetic Reviewer';
  assert.deepStrictEqual(validateElement(el).errors, []);
});

test('each broken element is refused with the path of the fault', () => {
  const cases = [
    ['element.id', e => { e.id = 'Body Temperature'; }],
    ['element.id', e => { e.id = 'core.t-386661006'; }],
    ['element.version', e => { e.version = '0.1'; }],
    ['element.kind', e => { e.kind = 'vital'; }],
    ['element.definition', e => { delete e.definition; }],
    ['element.extra', e => { e.extra = []; }],
    ['element.value.unit', e => { delete e.value.unit; }],
    ['element.value.plausibleRange', e => { e.value.plausibleRange = { low: 45, high: 25 }; }],
    ['element.value.allowedValues', e => { e.value = { valueType: 'coded' }; }],
    ['element.anchor.codes', e => { e.anchor.codes = []; }],
    ['element.anchor.codes[0].system', e => { e.anchor.codes[0].system = 'http://hl7.org/fhir/sid/icd-10'; }],
    ['element.anchor.codes[0].version', e => { delete e.anchor.codes[0].version; }],
    ['element.dependencies[0].kind', e => { e.dependencies[0].kind = 'weather'; }],
    ['element.dependencies[0].id', e => { e.dependencies[0] = { kind: 'element', id: e.id, version: '0.1.0' }; }],
    ['element.governance.reviewer', e => { e.status = 'published'; }],
    ['element.governance.reviewer', e => { e.version = '1.0.0'; }],
    ['element.governance.reviewer', e => { e.governance.reviewer = 'Someone'; }]
  ];
  for (const [at, breakIt] of cases) {
    const el = example();
    breakIt(el);
    const r = validateElement(el);
    assert.strictEqual(r.ok, false, at);
    assert.ok(r.errors.some(m => m.startsWith(at + ':')), `${at}: got ${r.errors.join(' | ')}`);
  }
  for (const no of [null, [], 'x']) assert.strictEqual(validateElement(no).ok, false);
});

const icd = () => ({ system: 'http://hl7.org/fhir/sid/icd-10', code: 'R50.9', mapType: 'related', sourceVersion: 'demo-1', reviewStatus: 'draft' });
const bound = () => ({ ...example(),
  bindings: [
    { scope: 'internal', app: 'emr', formField: 'temperature', code: { system: 'http://loinc.org', code: '8310-5' } },
    { scope: 'internal', app: 'basic-emr', formField: 'temp', localCode: 'TEMP' },
    { scope: 'external', fhirPath: 'Observation.valueQuantity', systems: ['http://loinc.org', 'urn:synthetic:local'] }
  ],
  crosswalks: [icd()] });

test('internal and external bindings and an ICD crosswalk are valid', () => {
  assert.deepStrictEqual(validateElement(bound()).errors, []);
});

test('broken bindings and crosswalks are refused with the path of the fault', () => {
  const cases = [
    ['element.bindings[0]', e => { e.bindings[0].localCode = 'X'; }],
    ['element.bindings[1]', e => { delete e.bindings[1].localCode; }],
    ['element.bindings[0].code.system', e => { e.bindings[0].code.system = 'http://hl7.org/fhir/sid/icd-10'; }],
    ['element.bindings[2].systems', e => { e.bindings[2].systems = []; }],
    ['element.bindings[2].scope', e => { e.bindings[2].scope = 'other'; }],
    ['element.crosswalks[0].mapType', e => { e.crosswalks[0].mapType = 'same'; }],
    ['element.crosswalks[0].sourceVersion', e => { delete e.crosswalks[0].sourceVersion; }],
    ['element.crosswalks[0].reviewer', e => { e.crosswalks[0].reviewStatus = 'reviewed'; }],
    ['element.crosswalks[1].code', e => { e.crosswalks.push(icd()); }],
    ['element.crosswalks[0].code', e => { Object.assign(e.crosswalks[0], { system: 'http://loinc.org', code: '8310-5' }); }],
    ['element.anchor.codes[0].system', e => { e.anchor.codes[0] = { system: icd().system, code: 'R50.9', version: 'demo-1' }; }]
  ];
  for (const [at, breakIt] of cases) {
    const el = bound();
    breakIt(el);
    const r = validateElement(el);
    assert.ok(!r.ok && r.errors.some(m => m.startsWith(at + ':')), `${at}: got ${r.errors.join(' | ')}`);
  }
});
