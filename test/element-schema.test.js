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
    ['element.bindings', e => { e.bindings = []; }],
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
