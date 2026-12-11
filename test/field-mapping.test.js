'use strict';
// Encyclopedia chunk 7.4: the field-mapping tool (S7.09a). PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const { mapFields, FORMAT } = require('../scripts/field-mapping');
const { load } = require('../scripts/graph-queries');

const { elements } = load();
const one = (field, codes, o) => mapFields(elements, [{ field, codes }], o).fields[0];

test('a field whose code is an anchor code maps to that element', () => {
  const m = one('lab.hba1c', [{ system: 'loinc', code: '4548-4' }]);
  assert.deepStrictEqual([m.status, m.element, m.via, m.draft], ['mapped', 'dm.hba1c', 'anchor', true]);
});

test('several codes that agree map once; an ICD-10 crosswalk alone says crosswalk', () => {
  const a = one('dx.dm2', [{ system: 'snomed', code: '44054006' }, { system: 'icd-10', code: 'E11' }]);
  assert.deepStrictEqual([a.status, a.element, a.via], ['mapped', 'dm.type-2-diabetes', 'anchor']);
  const b = one('dx.htn', [{ system: 'icd-10', code: 'I10' }]);
  assert.deepStrictEqual([b.status, b.element, b.via], ['mapped', 'htn.hypertension', 'crosswalk']);
});

test('codes that point to different elements are ambiguous and none is chosen', () => {
  const m = one('dx.mixed', [{ system: 'snomed', code: '44054006' }, { system: 'loinc', code: '4548-4' }]);
  assert.strictEqual(m.status, 'ambiguous');
  assert.deepStrictEqual(m.matches.map(x => x.element), ['dm.hba1c', 'dm.type-2-diabetes']);
  assert.strictEqual(m.element, null);
});

test('no codes, an unknown code or an unknown system is unmapped with a reason; the field name is never used', () => {
  assert.deepStrictEqual([one('HbA1c', []).status, one('HbA1c', []).reason], ['unmapped', 'no-codes']);
  assert.strictEqual(one('hba1c', undefined).reason, 'no-codes');
  assert.deepStrictEqual([one('x', [{ system: 'loinc', code: '0000-0' }]).status, one('x', [{ system: 'loinc', code: '0000-0' }]).reason], ['unmapped', 'no-match']);
  assert.strictEqual(one('x', [{ system: 'made-up', code: '1' }]).reason, 'unknown-system');
  assert.strictEqual(mapFields(elements, [{ codes: [{ system: 'loinc', code: '4548-4' }] }]).fields[0].reason, 'no-field-name');
});

test('one bad code does not hide a good one; two fields on one element are said, not merged', () => {
  const m = one('a', [{ system: 'made-up', code: '1' }, { system: 'loinc', code: '4548-4' }]);
  assert.deepStrictEqual([m.status, m.element], ['mapped', 'dm.hba1c']);
  const r = mapFields(elements, [{ field: 'a', codes: [{ system: 'loinc', code: '4548-4' }] }, { field: 'b', codes: [{ system: 'loinc', code: '4548-4' }] }]);
  assert.deepStrictEqual(r.fields.map(f => f.sharedElement), [true, true]);
  assert.deepStrictEqual(r.totals, { fields: 2, mapped: 2, ambiguous: 0, unmapped: 0 });
  assert.strictEqual(r.format, FORMAT);
});

test('reviewedOnly drops draft routes, so a draft-only field becomes unmapped', () => {
  const m = one('dx.htn', [{ system: 'icd-10', code: 'I10' }], { reviewedOnly: true });
  assert.strictEqual(m.status, 'unmapped');
});

test('command line: reads a file, prints the map, exits 1 when something is not mapped, 2 on a bad file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fm-')), f = path.join(dir, 'f.json');
  const run = (...a) => spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'field-mapping.js'), ...a], { encoding: 'utf8' });
  fs.writeFileSync(f, JSON.stringify({ fields: [{ field: 'lab.hba1c', codes: [{ system: 'loinc', code: '4548-4' }] }] }));
  let r = run(f); assert.strictEqual(r.status, 0); assert.strictEqual(JSON.parse(r.stdout).totals.mapped, 1);
  fs.writeFileSync(f, JSON.stringify([{ field: 'free.text', codes: [] }]));
  r = run(f); assert.strictEqual(r.status, 1); assert.strictEqual(JSON.parse(r.stdout).fields[0].reason, 'no-codes');
  assert.strictEqual(run(path.join(dir, 'nope.json')).status, 2);
  assert.strictEqual(run().status, 2);
});
