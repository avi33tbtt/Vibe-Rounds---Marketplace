'use strict';
// Encyclopedia chunk 5.2, parts 1 and 2 (elements, trajectories, libraries, measures): FHIR package. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { buildFhirPackage, projectElements, projectTrajectories, projectLibrariesAndMeasures, OUT } = require('../scripts/build-fhir-package');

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
  assert.strictEqual(p.observationDefinitions.length, 13);
  assert.strictEqual(p.valueSets.length, 19);
  assert.strictEqual(p.skipped.length, 11);
  assert.ok(p.skipped.every(s => /composite/.test(s.reason)));
  assert.deepStrictEqual(p.codeSystemReferences.map(c => c.url), ['http://loinc.org', 'http://snomed.info/sct', 'http://www.nlm.nih.gov/research/umls/rxnorm']);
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

const traj = (o = {}) => ({ id: 'a.path', type: 'trajectory-definition', version: '0.1.0', status: 'draft', content: { id: 'a.path', version: '0.1.0', name: 'Path', status: 'draft', dependencies: [{ kind: 'form', id: 'a.form', version: '0.2.0' }], entry: { elements: ['a.temp'], label: 'suggestion' }, steps: [{ id: 's1', label: 'One', forms: ['a.form'] }, { id: 's2', label: 'Two', elements: ['a.temp'], dueWithinHours: 4 }], ...o } });

test('real content: the fever trajectory becomes its own PlanDefinition with entry, two steps, bindings and a 6 hour offset', () => {
  const p = real();
  assert.strictEqual(p.planDefinitions.length, 2);
  const pd = p.planDefinitions.find(x => x.action.some(a => a.id === 'recheck'));
  assert.deepStrictEqual([pd.status, pd.experimental], ['draft', true]);
  assert.deepStrictEqual(pd.action.map(a => a.id), ['entry', 'measure', 'recheck']);
  assert.match(pd.action[0].title, /indication-for-assessment/);
  const vs = new Set(p.valueSets.map(v => v.url));
  for (const a of pd.action) for (const i of a.input || []) assert.ok(vs.has(i.codeFilter[0].valueSet));
  assert.strictEqual(pd.action[2].relatedAction[0].offsetRange.high.value, 6);
  assert.match(pd.action[1].documentation[0].resource, /:form:core\.vitals-form\|0\.1\.0$/);
  assert.ok(!JSON.stringify(pd).includes('Questionnaire'));
});

test('a step with no due time has no relatedAction; the offset follows the step before; the entry label is kept', () => {
  const [pd] = projectTrajectories([el(), traj()]);
  assert.strictEqual(pd.action[1].relatedAction, undefined);
  assert.strictEqual(pd.action[2].relatedAction[0].actionId, 's1');
  assert.match(pd.action[0].title, /suggestion/);
});

test('an element without an anchor code is a reference, never an invented value set; a reviewed trajectory is active', () => {
  const comp = el({ kind: 'composite', anchor: {} }); comp.content.id = comp.id = 'a.comp';
  const [pd] = projectTrajectories([comp, traj({ status: 'reviewed', entry: { elements: ['a.comp'], label: 'suggestion' } })]);
  assert.strictEqual(pd.status, 'active'); assert.strictEqual(pd.experimental, false);
  assert.strictEqual(pd.action[0].input, undefined);
  assert.match(pd.action[0].documentation[0].display, /no anchor code/);
});

const lib = (o = {}) => ({ id: 'a.lib', type: 'cql-library', version: '0.1.0', status: 'draft', content: { id: 'a.lib', version: '0.1.0', name: 'Lib', libraryName: 'Lib', status: 'draft', compiled: 'not-checked', dependencies: [{ kind: 'element', id: 'a.temp', version: '0.1.0' }], source: "library Lib version '0.1.0'\n", ...o } });
const spec = (m, o = {}) => ({ id: 'a.spec', type: 'analytics-spec', version: '0.1.0', status: 'draft', content: { id: 'a.spec', version: '0.1.0', name: 'Spec', status: 'draft', apps: ['case'], inputs: [{ id: 'x', elementId: 'a.temp', role: 'measure' }], measure: { input: 'x', ...m }, ...o } });

test('real content: one Library carrying the CQL text unchanged and one Measure with no population criteria', () => {
  const p = real();
  assert.strictEqual(p.libraries.length, 1); assert.strictEqual(p.measures.length, 1);
  const src = JSON.parse(read('encyclopedia/cql-library/core.fever-check/0.1.0.json')).source;
  assert.strictEqual(Buffer.from(p.libraries[0].content[0].data, 'base64').toString('utf8'), src);
  assert.strictEqual(p.libraries[0].content[0].contentType, 'text/cql');
  assert.match(p.libraries[0].description, /not been compiled/); assert.match(p.libraries[0].description, /Optional export/);
  const m = p.measures[0];
  assert.strictEqual(m.group, undefined); assert.strictEqual(m.identifier[0].value, 'days-since-last');
  assert.match(m.description, /No population criteria/);
  const vs = new Set(p.valueSets.map(v => v.url));
  for (const r of m.relatedArtifact) assert.ok(vs.has(r.resource));
});

test('a library with a reviewed status is active; a compiled marker other than not-checked drops the warning; unbound elements are references', () => {
  const comp = el({ kind: 'composite', anchor: {} }); comp.content.id = comp.id = 'a.comp';
  const r = projectLibrariesAndMeasures([el(), comp, lib({ status: 'reviewed', compiled: 'ok', dependencies: [{ kind: 'element', id: 'a.temp' }, { kind: 'element', id: 'a.comp' }] })]);
  assert.strictEqual(r.libraries[0].status, 'active');
  assert.ok(!/not been compiled/.test(r.libraries[0].description));
  assert.strictEqual(r.libraries[0].dataRequirement.length, 1);
  assert.match(r.libraries[0].relatedArtifact[0].display, /no anchor code/);
});

test('only proportion-in-range gets a scoring, and its range is written in the description', () => {
  const a = projectLibrariesAndMeasures([el(), spec({ kind: 'proportion-in-range', range: { low: 4, high: 7 } })]).measures[0];
  assert.strictEqual(a.scoring.coding[0].code, 'proportion'); assert.match(a.description, /Range 4 to 7/);
  const b = projectLibrariesAndMeasures([el(), spec({ kind: 'count' })]).measures[0];
  assert.strictEqual(b.scoring, undefined);
});
