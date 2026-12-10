'use strict';
// Encyclopedia chunk 5.3 (S7.06e): structural check against the FHIR R4 model. PROTOTYPE. Synthetic data only. Not for clinical use.
// The Java part runs only when a validator jar is given in VALIDATOR_JAR (it is 200 MB and is not in the repo); the pure part always runs.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { diffDropped, resourcesOf, checkFhirStructure } = require('../scripts/check-fhir-structure');

const root = path.join(__dirname, '..');
const pkg = () => JSON.parse(fs.readFileSync(path.join(root, 'encyclopedia', 'projections', 'fhir', 'package.json'), 'utf8'));
const jar = process.env.VALIDATOR_JAR && fs.existsSync(process.env.VALIDATOR_JAR) ? process.env.VALIDATOR_JAR : null;

test('diffDropped reports dropped elements, dropped array items and changed values, and nothing for equal input', () => {
  const a = { x: 1, y: { z: [1, { k: 2 }] }, w: 'a' };
  assert.deepStrictEqual(diffDropped(a, JSON.parse(JSON.stringify(a))), []);
  assert.deepStrictEqual(diffDropped(a, { x: 1, y: { z: [1, {}] }, w: 'b' }), ['.y.z[1].k', '.w changed "a" -> "b"']);
  assert.deepStrictEqual(diffDropped({ a: [1, 2] }, { a: [1] }), ['.a[1]']);
});

test('every generated resource has a resourceType and an id, and the package has the five sections', () => {
  const r = resourcesOf(pkg());
  assert.strictEqual(r.length, 14);
  assert.ok(r.every(x => x.resourceType && x.id));
});

test('the two R4 mistakes found in S7.06e stay fixed: no status on ObservationDefinition, documentation (not relatedArtifact) on a PlanDefinition action', () => {
  const p = pkg();
  for (const o of p.observationDefinitions) { assert.strictEqual(o.status, undefined); assert.ok(o.meta.tag.some(t => t.code === 'draft')); }
  for (const pd of p.planDefinitions) for (const a of pd.action) assert.strictEqual(a.relatedArtifact, undefined);
});

test('without a jar the command says NOT RUN and exits 2, never 0', () => {
  const r = spawnSync(process.execPath, [path.join(root, 'scripts', 'check-fhir-structure.js')], { encoding: 'utf8', env: { ...process.env, VALIDATOR_JAR: '' } });
  assert.strictEqual(r.status, 2); assert.match(r.stderr, /NOT RUN/);
});

test('with the HL7 validator jar: the real package reads clean, and planted faults are caught', { skip: jar ? false : 'set VALIDATOR_JAR to run' }, () => {
  const ok = checkFhirStructure(pkg(), jar);
  assert.strictEqual(ok.ran, true); assert.deepStrictEqual(ok.problems, []); assert.strictEqual(ok.checked, 14);
  const bad = pkg();
  bad.observationDefinitions[0].status = 'draft';
  bad.planDefinitions[0].action[1].relatedArtifact = [{ type: 'depends-on', resource: 'urn:x' }];
  bad.valueSets[0].bogus = 1;
  const r = checkFhirStructure(bad, jar);
  assert.strictEqual(r.problems.length, 3);
  assert.ok(r.problems.some(p => /\.status is not valid/.test(p)) && r.problems.some(p => /relatedArtifact/.test(p)) && r.problems.some(p => /\.bogus/.test(p)));
});
