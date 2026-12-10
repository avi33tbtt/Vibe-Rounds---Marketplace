'use strict';
// Encyclopedia chunk 4.1: internal forms built from elements. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { validateForm, checkFormAgainstElements } = require('../scripts/form-schema');
const { load } = require('../scripts/graph-queries');

const good = () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'encyclopedia', 'form', 'core.vitals-form', '0.1.0.json'), 'utf8'));
const { elements } = load();
const errs = f => validateForm(f).errors.join(' | ');

test('the draft vitals form is valid and agrees with its elements', () => {
  const f = good();
  assert.deepStrictEqual(validateForm(f), { ok: true, errors: [] });
  assert.deepStrictEqual(checkFormAgainstElements(f, elements), []);
  assert.strictEqual(f.status, 'draft');
});

test('planted shape faults are each refused', () => {
  let f = good(); f.fields[1].elementId = 'core.fever'; assert.match(errs(f), /elementId.*listed in form.dependencies/);
  f = good(); f.fields[1].id = 'temperature'; assert.match(errs(f), /used twice/);
  f = good(); f.fields[1].elementId = 'core.body-temperature'; assert.match(errs(f), /asked twice/);
  f = good(); f.fields.pop(); assert.match(errs(f), /listed but no field uses it/);
  f = good(); f.fields[0].input = 'choice'; assert.match(errs(f), /allowedValues/);
  f = good(); f.fields[0].allowedValues = ['a']; assert.match(errs(f), /only a choice field/);
  f = good(); f.dependencies[0].version = '0.1'; assert.match(errs(f), /exact MAJOR/);
  f = good(); f.governance.reviewer = 'x'; assert.match(errs(f), /only a reviewed form has a reviewer/);
  f = good(); f.status = 'reviewed'; assert.match(errs(f), /needs governance.reviewStatus/);
  f = good(); f.codes = []; assert.match(errs(f), /not a field of this schema/);
});

test('fields are checked against the element: unit, input type, composite, missing version', () => {
  let f = good(); f.fields[0].unit = 'degF'; assert.match(checkFormAgainstElements(f, elements).join(), /has unit Cel/);
  f = good(); f.fields[0].input = 'text'; delete f.fields[0].unit; assert.match(checkFormAgainstElements(f, elements).join(), /needs input "number"/);
  f = good(); f.dependencies.push({ kind: 'element', id: 'core.vitals', version: '0.1.0' }); f.fields.push({ id: 'v', label: 'V', elementId: 'core.vitals', input: 'text', required: false });
  assert.match(checkFormAgainstElements(f, elements).join(), /has no value, so it cannot be a field/);
  f = good(); f.dependencies[0].version = '9.9.9'; assert.match(checkFormAgainstElements(f, elements).join(), /not found/);
});

test('the index refuses a form whose field disagrees with its element', () => {
  const { build } = require('../scripts/build-encyclopedia-index');
  const dir = path.join(__dirname, '..', 'encyclopedia', 'form', 'core.vitals-form'), file = path.join(dir, '0.1.0.json');
  const orig = fs.readFileSync(file);
  try {
    const f = good(); f.fields[0].unit = 'degF'; fs.writeFileSync(file, JSON.stringify(f, null, 2));
    assert.ok(build().problems.some(p => /has unit Cel/.test(p)));
  } finally { fs.writeFileSync(file, orig); }
  assert.deepStrictEqual(build().problems, []);
});
