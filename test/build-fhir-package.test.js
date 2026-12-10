'use strict';
// Encyclopedia chunk 5.2, part 1 (elements): FHIR package. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { buildFhirPackage, projectElements, OUT } = require('../scripts/build-fhir-package');

const root = path.join(__dirname, '..');
const entries = () => JSON.parse(fs.readFileSync(path.join(root, 'encyclopedia', 'index.json'), 'utf8')).entries;
const read = p => fs.readFileSync(path.join(root, p));
const real = () => JSON.parse(buildFhirPackage(entries(), read).text);
const el = (o = {}) => ({ id: 'a.temp', type: 'encyclopedia-element', version: '0.1.0', status: 'draft', content: { id: 'a.temp', version: '0.1.0', name: 'Temp', kind: 'observation', status: 'draft', value: { valueType: 'quantity', unit: 'Cel' }, anchor: { fhirResource: 'Observation', codes: [{ system: 'http://loinc.org', code: '1-1' }], }, ...o } });

test('the committed package is current and repeatable', () => {
  assert.strictEqual(fs.readFileSync(OUT, 'utf8'), buildFhirPackage(entries(), read).text);
});

test('real content: observations, value sets, code systems and skipped composites add up', () => {
  const p = real();
  assert.strictEqual(p.observationDefinitions.length, 4);
  assert.strictEqual(p.valueSets.length, 7);
  assert.strictEqual(p.skipped.length, 11);
  assert.ok(p.skipped.every(s => /composite/.test(s.reason)));
  assert.deepStrictEqual(p.codeSystemReferences.map(c => c.url), ['http://loinc.org', 'http://snomed.info/sct']);
  assert.ok(p.valueSets.every(v => v.status === 'draft' && v.experimental === true && /unverified/.test(v.description)));
  const t = p.observationDefinitions.find(o => o.id === 'core-body-temperature');
  assert.deepStrictEqual(t.permittedDataType, ['Quantity']);
  assert.strictEqual(t.quantitativeDetails.unit.coding[0].code, 'Cel');
  assert.ok(!('Questionnaire' in p) && !JSON.stringify(p).includes('"resourceType":"Questionnaire"'));
});

test('only anchor codes are bound; ICD-10 crosswalks never appear', () => {
  const s = JSON.stringify(real());
  assert.ok(!s.includes('hl7.org/fhir/sid/icd-10'));
  const r = projectElements([el({ crosswalks: [{ system: 'http://hl7.org/fhir/sid/icd-10', code: 'E11' }] })]);
  assert.ok(!JSON.stringify(r).includes('icd-10'));
});

test('status follows the element: draft is draft and experimental, reviewed is active, deprecated is retired', () => {
  const s = st => projectElements([el({ status: st })]).valueSets[0];
  assert.deepStrictEqual([s('draft').status, s('draft').experimental], ['draft', true]);
  assert.deepStrictEqual([s('reviewed').status, s('reviewed').experimental], ['active', false]);
  assert.strictEqual(s('deprecated').status, 'retired');
  assert.ok(!/unverified/.test(s('reviewed').description));
});

test('an element with no anchor code is skipped with a reason, never filled in; an unknown system is flagged', () => {
  const r = projectElements([el({ kind: 'composite', anchor: {} }), el({ anchor: { fhirResource: 'Observation', codes: [{ system: 'urn:x', code: '1' }] } })]);
  assert.strictEqual(r.skipped.length, 1);
  assert.match(r.codeSystemReferences[0].note, /no terminology reference/);
});

test('a changed source file stops the build', () => {
  assert.match(buildFhirPackage(entries(), p => Buffer.from(read(p).toString() + ' ')).problems[0], /checksum/);
});

test('--check passes on the real package', () => {
  const r = spawnSync(process.execPath, [path.join(root, 'scripts', 'build-fhir-package.js'), '--check'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
});
