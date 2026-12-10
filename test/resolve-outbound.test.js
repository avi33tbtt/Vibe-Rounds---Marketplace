'use strict';
// Encyclopedia chunk 2.4: the outbound resolver. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const path = require('path');
const { resolveElement } = require('../scripts/resolve-outbound');
const { resolveCode } = require('../scripts/resolve-inbound');
const { load } = require('../scripts/graph-queries');

const { elements } = load();
const out = (id, o) => resolveElement(elements, id, o);

test('an observation element gives its LOINC code and a FHIR definition with the unit', () => {
  const r = out('dm.hba1c');
  assert.deepStrictEqual([r.found, r.kind, r.draft], [true, 'observation', true]);
  assert.deepStrictEqual(r.fhir, { resource: 'Observation', codePath: 'Observation.code', valuePath: 'Observation.valueQuantity', coding: [{ system: 'http://loinc.org', code: '4548-4' }], value: { fhirType: 'Quantity', unit: '%' } });
  assert.deepStrictEqual(r.codes.map(c => [c.role, c.code, c.version]), [['primary', '4548-4', 'demo-1']]);
});

test('a condition element gives SNOMED CT as primary and ICD-10 only as crosswalks, never in the coding', () => {
  const r = out('htn.hypertension');
  assert.deepStrictEqual(r.codes.filter(c => c.role === 'primary').map(c => c.code), ['38341003']);
  assert.deepStrictEqual(r.codes.filter(c => c.role === 'crosswalk').map(c => c.code), ['I10', 'I11', 'I12', 'I13', 'I15']);
  assert.ok(r.codes.filter(c => c.role === 'crosswalk').every(c => c.mapType === 'narrower' && c.reviewStatus === 'draft' && c.draft));
  assert.deepStrictEqual(r.fhir.coding, [{ system: 'http://snomed.info/sct', code: '38341003' }]);
  assert.strictEqual(r.fhir.codePath, 'Condition.code');
});

test('systems filter the codes; a system the element lacks is reported as missing, not filled in', () => {
  const r = out('dm.type-2-diabetes', { systems: ['icd-10', 'rxnorm'] });
  assert.deepStrictEqual(r.codes.map(c => c.code), ['E11']);
  assert.deepStrictEqual(r.missing, ['http://www.nlm.nih.gov/research/umls/rxnorm']);
  assert.deepStrictEqual(r.fhir.coding, [], 'ICD-10 is not a primary code, so none is left for the coding');
  assert.deepStrictEqual(out('dm.hba1c', { systems: 'snomed' }).missing, ['http://snomed.info/sct']);
  assert.strictEqual(out('dm.hba1c', { systems: ['urn:local'] }).error, 'unknown-system');
});

test('reviewedOnly drops draft crosswalks; the draft element itself is still returned and labelled', () => {
  const r = out('core.fever', { reviewedOnly: true });
  assert.deepStrictEqual(r.codes.map(c => c.role), ['primary']);
  assert.strictEqual(r.draft, true);
});

test('a composite element has no FHIR representation and says why; an unknown id is not found', () => {
  const r = out('dm.glycaemic-monitoring');
  assert.deepStrictEqual([r.found, r.fhir, r.codes], [true, null, []]);
  assert.match(r.reason, /composite/);
  assert.deepStrictEqual(out('no.such'), { found: false, id: 'no.such', codes: [], fhir: null, missing: [] });
  assert.strictEqual(resolveElement(null, 'x').found, false);
  assert.strictEqual(resolveElement(elements, undefined).found, false);
});

test('round trip: every code the outbound resolver gives resolves back to the same element inbound', () => {
  let n = 0;
  for (const el of elements) for (const c of out(el.id).codes) {
    const back = resolveCode(elements, { system: c.system, code: c.code });
    assert.ok(back.matches.some(m => m.element === el.id), `${el.id} ${c.system}|${c.code}`);
    n++;
  }
  assert.ok(n >= 12, 'the slice elements were covered');
});

test('the command line prints the resolution; with no argument it exits 2', () => {
  const run = (...a) => spawnSync('node', [path.join(__dirname, '..', 'scripts', 'resolve-outbound.js'), ...a], { encoding: 'utf8' });
  const ok = run('dm.hba1c', '--systems', 'loinc');
  assert.strictEqual(ok.status, 0);
  assert.deepStrictEqual(JSON.parse(ok.stdout).codes.map(c => c.code), ['4548-4']);
  assert.strictEqual(run().status, 2);
});
