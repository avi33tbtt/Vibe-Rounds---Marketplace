'use strict';
// Encyclopedia chunk 2.3: the inbound resolver. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const path = require('path');
const { resolveCode, resolveCodes } = require('../scripts/resolve-inbound');
const { load } = require('../scripts/graph-queries');

const { elements } = load();
const r = (system, code, o) => resolveCode(elements, { system, code }, o);
const ids = x => x.matches.map(m => m.element);

test('an anchor code resolves to its element, in any spelling of the system', () => {
  for (const s of ['snomed', 'SNOMED CT', 'http://snomed.info/sct']) assert.deepStrictEqual([r(s, '44054006').status, ids(r(s, '44054006'))], ['anchor', ['dm.type-2-diabetes']]);
  assert.deepStrictEqual(ids(r('loinc', '4548-4')), ['dm.hba1c']);
  assert.deepStrictEqual(ids(r('loinc', '85354-9')), ['core.blood-pressure']);
  assert.strictEqual(r('snomed', '44054006').matches[0].via, 'anchor');
  assert.strictEqual(r('snomed', '44054006').matches[0].draft, true, 'draft elements are labelled');
});

test('an ICD-10 code resolves through a crosswalk, labelled with its map type and draft status', () => {
  const a = r('icd-10', 'E11');
  assert.deepStrictEqual([a.status, ids(a)], ['crosswalk', ['dm.type-2-diabetes']]);
  assert.deepStrictEqual([a.matches[0].mapType, a.matches[0].reviewStatus, a.matches[0].matchedBy, a.matches[0].draft], ['broader', 'draft', 'code', true]);
  assert.deepStrictEqual(ids(r('ICD10', 'I10')), ['htn.hypertension']);
  assert.deepStrictEqual(ids(r('http://hl7.org/fhir/sid/icd-10', 'R50.9')), ['core.fever']);
});

test('a dotted ICD-10 code is also tried without the dot, and says so; nothing else is fuzzy', () => {
  const a = r('icd-10', 'E11.9');
  assert.deepStrictEqual([a.status, ids(a), a.matches[0].matchedBy, a.matches[0].matchedCode], ['crosswalk', ['dm.type-2-diabetes'], 'parent-code', 'E11']);
  assert.strictEqual(r('icd-10', 'R50.0').status, 'unmapped', 'R50.0 is not R50.9: no guess');
  assert.strictEqual(r('icd-10', 'E1').status, 'unmapped');
  assert.strictEqual(r('icd-10', 'e11').status, 'unmapped', 'codes are not case-folded');
  assert.strictEqual(r('snomed', '44054006.1').status, 'unmapped', 'the dot rule is for ICD-10 only');
});

test('unmapped says why: unknown system, bad code, no match; local codes are not guessed', () => {
  assert.deepStrictEqual([r('urn:local', 'X1').status, r('urn:local', 'X1').reason], ['unmapped', 'unknown-system']);
  assert.strictEqual(r(undefined, '1').reason, 'unknown-system');
  for (const c of ['', ' ', 'a b', 'a|b', undefined, 5, 'x'.repeat(65)]) assert.strictEqual(r('snomed', c).reason, 'bad-code', String(c));
  assert.strictEqual(r('snomed', '1').reason, 'no-match');
  assert.deepStrictEqual(resolveCode(elements, null).reason, 'unknown-system');
  assert.deepStrictEqual(resolveCodes(elements, 'x'), []);
});

test('reviewedOnly drops draft matches; an anchor beats a crosswalk; two elements are ambiguous, not chosen', () => {
  assert.strictEqual(r('icd-10', 'E11', { reviewedOnly: true }).reason, 'no-match');
  const fake = [
    { id: 'a.one', status: 'reviewed', anchor: { codes: [{ system: 'http://snomed.info/sct', code: '1' }] }, crosswalks: [{ system: 'http://hl7.org/fhir/sid/icd-10', code: 'Z1', mapType: 'equivalent', reviewStatus: 'reviewed', reviewer: 'X' }] },
    { id: 'a.two', status: 'reviewed', crosswalks: [{ system: 'http://hl7.org/fhir/sid/icd-10', code: 'Z1', mapType: 'broader', reviewStatus: 'reviewed', reviewer: 'X' }] },
    { id: 'a.three', status: 'reviewed', anchor: { codes: [{ system: 'http://snomed.info/sct', code: '1' }] } },
  ];
  const amb = resolveCode(fake, { system: 'icd-10', code: 'Z1' }, { reviewedOnly: true });
  assert.deepStrictEqual([amb.status, amb.matches.map(m => m.element)], ['ambiguous', ['a.one', 'a.two']]);
  const anc = resolveCode(fake, { system: 'snomed', code: '1' });
  assert.deepStrictEqual([anc.status, anc.matches.map(m => m.via)], ['ambiguous', ['anchor', 'anchor']]);
  const one = resolveCode(fake.slice(0, 1), { system: 'snomed', code: '1' });
  assert.deepStrictEqual([one.status, one.matches[0].draft], ['anchor', false]);
});

test('the command line prints the resolution as JSON; with no argument it exits 2', () => {
  const run = (...a) => spawnSync('node', [path.join(__dirname, '..', 'scripts', 'resolve-inbound.js'), ...a], { encoding: 'utf8' });
  const ok = run('icd-10|I10', 'urn:x|1');
  assert.strictEqual(ok.status, 0);
  const out = JSON.parse(ok.stdout);
  assert.deepStrictEqual(out.map(o => o.status), ['crosswalk', 'unmapped']);
  assert.strictEqual(run().status, 2);
});
