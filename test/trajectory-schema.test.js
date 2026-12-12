'use strict';
// Encyclopedia chunk 4.2: trajectory definitions. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { validateTrajectory, checkTrajectoryAgainst } = require('../scripts/trajectory-schema');
const { load } = require('../scripts/graph-queries');

const root = path.join(__dirname, '..');
const file = path.join(root, 'encyclopedia', 'trajectory-definition', 'core.fever-trajectory', '0.1.0.json');
const good = () => JSON.parse(fs.readFileSync(file, 'utf8'));
const form = JSON.parse(fs.readFileSync(path.join(root, 'encyclopedia', 'form', 'core.vitals-form', '0.1.0.json'), 'utf8'));
const { elements } = load();
const errs = t => validateTrajectory(t).errors.join(' | ');

test('the draft fever trajectory is valid and everything it names exists', () => {
  const t = good();
  assert.deepStrictEqual(validateTrajectory(t), { ok: true, errors: [] });
  assert.deepStrictEqual(checkTrajectoryAgainst(t, { elements, forms: [form] }), []);
  assert.strictEqual(t.entry.label, 'indication-for-assessment');
});

test('planted shape faults are each refused', () => {
  let t = good(); t.entry.label = 'confirmed-finding'; assert.match(errs(t), /never confirms a pathway/);
  t = good(); t.steps[0].forms = ['core.other-form']; assert.match(errs(t), /not listed in trajectory.dependencies/);
  t = good(); t.steps[1].id = 'measure'; assert.match(errs(t), /used twice/);
  t = good(); t.steps[1] = { id: 'recheck', label: 'x' }; assert.match(errs(t), /at least one form or element/);
  t = good(); t.steps[1].dueWithinHours = 0; assert.match(errs(t), /whole number of hours/);
  t = good(); t.steps[1].elements = ['core.body-temperature', 'core.body-temperature']; assert.match(errs(t), /named twice/);
  t = good(); t.dependencies.push({ kind: 'element', id: 'core.vitals', version: '0.1.0' }); assert.match(errs(t), /listed but nothing uses it/);
  t = good(); t.entry.elements = []; assert.match(errs(t), /at least one element/);
  t = good(); t.dependencies[2].kind = 'rule'; assert.match(errs(t), /"element" or "form"/);
  t = good(); t.governance.reviewer = 'x'; assert.match(errs(t), /only a reviewed trajectory/);
  t = good(); t.rules = []; assert.match(errs(t), /not a field of this schema/);
});

test('a missing element, form or version is reported', () => {
  let t = good(); t.dependencies[2].version = '9.9.9'; assert.match(checkTrajectoryAgainst(t, { elements, forms: [form] }).join(), /form core.vitals-form 9.9.9 not found/);
  t = good(); assert.match(checkTrajectoryAgainst(t, { elements, forms: [] }).join(), /form core.vitals-form 0.1.0 not found/);
  t = good(); assert.match(checkTrajectoryAgainst(t, { elements: [], forms: [form] }).join(), /element core.fever 0.1.0 not found/);
});

test('the index refuses a trajectory naming a form that does not exist', () => {
  const { build } = require('../scripts/build-encyclopedia-index');
  const orig = fs.readFileSync(file);
  try {
    const t = good(); t.dependencies[2].version = '9.9.9'; fs.writeFileSync(file, JSON.stringify(t, null, 2));
    assert.ok(build().problems.some(p => /core.vitals-form 9.9.9/.test(p)));
  } finally { fs.writeFileSync(file, orig); }
  assert.deepStrictEqual(build().problems, []);
});

test('S12.10d2: a step may carry one SNOMED CT or LOINC code; ICD, RxNorm and malformed codes are refused', () => {
  const withCode = code => { const t = good(); t.steps[0].code = code; return t; };
  for (const c of [{ system: 'http://loinc.org', code: '8310-5', display: 'Body temperature' }, { system: 'http://snomed.info/sct', code: '386725007' }]) assert.strictEqual(errs(withCode(c)), '');
  for (const system of ['http://hl7.org/fhir/sid/icd-10', 'http://www.nlm.nih.gov/research/umls/rxnorm']) assert.match(errs(withCode({ system, code: '1' })), /SNOMED CT or LOINC/);
  assert.match(errs(withCode({ system: 'http://loinc.org', code: 'a b' })), /not a usable code/);
  assert.match(errs(withCode({ system: 'http://loinc.org' })), /code\.code: is required/);
  assert.match(errs(withCode('8310-5')), /must be an object/);
  assert.match(errs(withCode({ system: 'http://loinc.org', code: '8310-5', version: 'x' })), /not a field of this schema/);
});
