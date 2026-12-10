'use strict';
// Encyclopedia chunk 4.4: analytics specs. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { validateAnalyticsSpec, checkSpecAgainstElements } = require('../scripts/analytics-spec-schema');
const { load } = require('../scripts/graph-queries');

const root = path.join(__dirname, '..');
const file = path.join(root, 'encyclopedia', 'analytics-spec', 'dm.hba1c-recency', '0.1.0.json');
const good = () => JSON.parse(fs.readFileSync(file, 'utf8'));
const { elements } = load();
const packageExists = (id, v) => fs.existsSync(path.join(root, 'artefacts', id, `${v}.json`));
const errs = s => validateAnalyticsSpec(s).errors.join(' | ');
const chk = s => checkSpecAgainstElements(s, elements, { packageExists }).join(' | ');

test('the draft spec is valid and agrees with its elements and its related package', () => {
  const s = good();
  assert.deepStrictEqual(validateAnalyticsSpec(s), { ok: true, errors: [] });
  assert.deepStrictEqual(checkSpecAgainstElements(s, elements, { packageExists }), []);
  assert.deepStrictEqual(s.apps, ['case', 'cohort']);
});

test('planted shape faults are each refused', () => {
  let s = good(); s.apps = ['emr']; assert.match(errs(s), /spec.apps/);
  s = good(); s.apps = []; assert.match(errs(s), /spec.apps/);
  s = good(); s.inputs[1].role = 'measure'; assert.match(errs(s), /exactly one input with role measure \(found 2\)/);
  s = good(); s.inputs[0].elementId = 'core.fever'; assert.match(errs(s), /listed in spec.dependencies/);
  s = good(); s.measure.input = 'diabetes'; assert.match(errs(s), /input with role measure/);
  s = good(); s.measure.input = 'nope'; assert.match(errs(s), /id of an input/);
  s = good(); s.measure.kind = 'average'; assert.match(errs(s), /must be one of: latest-value/);
  s = good(); s.measure.range = { low: 1, high: 2 }; assert.match(errs(s), /only proportion-in-range has a range/);
  s = good(); s.measure.kind = 'proportion-in-range'; s.measure.range = { low: 9, high: 3 }; assert.match(errs(s), /low below high/);
  s = good(); s.measure.kind = 'proportion-in-range'; assert.match(errs(s), /range.*required|spec.measure.range/);
  s = good(); s.dependencies.push({ kind: 'element', id: 'core.fever', version: '0.1.0' }); assert.match(errs(s), /listed but no input uses it/);
  s = good(); s.formula = 'x'; assert.match(errs(s), /not a field of this schema/);
  s = good(); s.governance.reviewer = 'x'; assert.match(errs(s), /only a reviewed spec/);
});

test('inputs are read against their elements', () => {
  let s = good(); s.measure.kind = 'latest-value'; assert.deepStrictEqual(checkSpecAgainstElements(s, elements, { packageExists }), []);
  s = good(); s.dependencies[0] = { kind: 'element', id: 'core.fever', version: '0.1.0' }; s.inputs[0].elementId = 'core.fever'; s.measure.kind = 'trend';
  assert.match(chk(s), /trend needs a quantity element/);
  s = good(); s.dependencies[1] = { kind: 'element', id: 'core.body-temperature', version: '0.1.0' }; s.inputs[1].elementId = 'core.body-temperature';
  assert.match(chk(s), /group-by element must be a condition/);
  s = good(); s.dependencies[1] = { kind: 'element', id: 'core.vitals', version: '0.1.0' }; s.inputs[1].elementId = 'core.vitals';
  assert.match(chk(s), /composite/);
  s = good(); s.dependencies[0].version = '9.9.9'; assert.match(chk(s), /dm.hba1c 9.9.9 not found/);
  s = good(); s.relatedPackage.version = '9.9.9'; assert.match(chk(s), /related package dm.glycaemic-monitoring-gap 9.9.9 not found/);
});

test('the index refuses a spec naming a package that does not exist', () => {
  const { build } = require('../scripts/build-encyclopedia-index');
  const orig = fs.readFileSync(file);
  try {
    const s = good(); s.relatedPackage.id = 'no.such-package'; fs.writeFileSync(file, JSON.stringify(s, null, 2));
    assert.ok(build().problems.some(m => /no.such-package/.test(m)));
  } finally { fs.writeFileSync(file, orig); }
  assert.deepStrictEqual(build().problems, []);
});
