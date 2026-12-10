'use strict';
// Encyclopedia chunk 4.3 (first half): decision-support packages. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { validateSupport, checkSupportAgainstElements } = require('../scripts/support-schema');
const { load } = require('../scripts/graph-queries');

const file = path.join(__dirname, '..', 'encyclopedia', 'decision-support-package', 'core.fever-support', '0.1.0.json');
const good = () => JSON.parse(fs.readFileSync(file, 'utf8'));
const { elements } = load();
const errs = p => validateSupport(p).errors.join(' | ');

test('the draft fever package is valid, has all three rule kinds, and its elements exist', () => {
  const p = good();
  assert.deepStrictEqual(validateSupport(p), { ok: true, errors: [] });
  assert.deepStrictEqual(p.rules.map(r => r.kind), ['trigger', 'missing-data', 'eligibility']);
  assert.deepStrictEqual(checkSupportAgainstElements(p, elements), []);
});

test('planted shape faults are each refused', () => {
  let p = good(); p.rules[0].label = 'confirmed-finding'; assert.match(errs(p), /never confirms a finding/);
  p = good(); p.rules[0].elements = ['core.vitals']; assert.match(errs(p), /not listed in package.dependencies/);
  p = good(); p.rules[1].expect = 'core.fever'; assert.match(errs(p), /must be different elements/);
  p = good(); p.rules[1].withinDays = 0; assert.match(errs(p), /whole number of days/);
  p = good(); p.rules[2].exclude = ['core.fever']; assert.match(errs(p), /both included and excluded/);
  p = good(); delete p.rules[2].include; assert.match(errs(p), /needs include or exclude/);
  p = good(); p.rules[1].id = 'fever-recorded'; assert.match(errs(p), /used twice/);
  p = good(); p.rules[0].message = 'x'.repeat(301); assert.match(errs(p), /at most 300/);
  p = good(); p.rules[0].kind = 'cql'; assert.match(errs(p), /must be one of: trigger/);
  p = good(); p.rules = p.rules.slice(2); assert.match(errs(p), /element core.body-temperature is listed but no rule uses it/);
  p = good(); p.rules[0].when = { all: [] }; assert.match(errs(p), /not a field of this schema/);
  p = good(); p.governance.reviewer = 'x'; assert.match(errs(p), /only a reviewed package/);
});

test('a missing version or a composite element is reported', () => {
  let p = good(); p.dependencies[0].version = '9.9.9'; assert.match(checkSupportAgainstElements(p, elements).join(), /core.fever 9.9.9 not found/);
  p = good(); p.dependencies[0] = { kind: 'element', id: 'core.vitals', version: '0.1.0' };
  assert.match(checkSupportAgainstElements(p, elements).join(), /composite/);
});

test('the index refuses a package that names a missing element version', () => {
  const { build } = require('../scripts/build-encyclopedia-index');
  const orig = fs.readFileSync(file);
  try {
    const p = good(); p.dependencies[1].version = '9.9.9'; fs.writeFileSync(file, JSON.stringify(p, null, 2));
    assert.ok(build().problems.some(m => /core.body-temperature 9.9.9/.test(m)));
  } finally { fs.writeFileSync(file, orig); }
  assert.deepStrictEqual(build().problems, []);
});
