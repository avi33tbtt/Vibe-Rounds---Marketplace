'use strict';
// S7.01 (integration EMR-1): the coding coverage report. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { coverage, reportFor } = require('../scripts/coding-coverage');

const codes = (pkg) => reportFor('x.json', pkg).findings.map((f) => f.code);

test('the real fhir/ content has no package that matches only by ICD-10 or local codes', () => {
  const r = coverage(path.join(__dirname, '..', 'fhir'));
  assert.strictEqual(r.packages.length, 22);   // S12.13a: the snake bite Case pathway and profile; S12.12b: the fever Case pathway and profile; S13.08e: the heart failure Case pathway and profile; S13.09b: the COPD module; S13.10a: the COPD Case pathway and profile
  assert.deepStrictEqual(r.violations, []);
  const dm2 = r.packages.find((p) => p.file === 'fhir/cohort/modules/dm2.json');
  assert.ok(dm2.systems.SNOMED > 0 && dm2.systems.LOINC > 0 && dm2.systems.RxNorm > 0 && dm2.systems.ICD10 > 0);   // all four read from the real file
});

test('S7.13: each Case pathway has a draft SNOMED CT code from the manifest and no longer matches by words only', () => {
  const r = coverage(path.join(__dirname, '..', 'fhir'));
  const want = { 'dm2-comprehensive': ['44054006'], 'htn-comprehensive': ['38341003'], 'dm2-htn-cardiometabolic': ['44054006', '38341003'], ckd: ['709044004'] };
  for (const [id, c] of Object.entries(want)) {
    const p = r.packages.find((x) => x.file === `fhir/case/pathways/${id}.json`);
    assert.strictEqual(p.systems.SNOMED, c.length, id);
    assert.ok(!p.findings.some((f) => f.code === 'terms-only'), id);
  }
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fhir', 'manifest.json'), 'utf8'));
  assert.ok(m.case.pathways.every((p) => p.appliesWhen.codes.every((c) => c.system === 'SNOMED' && c.status === 'draft')), 'every pathway code is marked draft');
  // the copied template files are untouched: still words only, so the report needs the manifest for the codes
  const file = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fhir', 'case', 'pathways', 'dm2-comprehensive.json'), 'utf8'));
  assert.ok(!('codes' in file.appliesWhen));
  // planted fault: without the manifest codes the pathway is terms-only again
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cov-'));
  fs.mkdirSync(path.join(dir, 'fhir', 'case', 'pathways'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'fhir', 'case', 'pathways', 'x.json'), JSON.stringify(file));
  assert.ok(coverage(path.join(dir, 'fhir')).packages[0].findings.some((f) => f.code === 'terms-only'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('planted faults: ICD-10 only, local only, and a condition list without SNOMED are violations', () => {
  assert.deepStrictEqual(codes({ condition: { codes: [{ system: 'ICD10', code: 'I10' }] } }).filter((c) => c !== 'icd-crosswalk').sort(), ['condition-without-snomed', 'only-icd-or-local']);
  assert.ok(codes({ condition: { codes: [{ system: 'urn:local', code: 'X1' }] } }).includes('only-icd-or-local'));
  // a SNOMED code beside ICD-10 is fine (ICD-10 is a crosswalk, noted only)
  assert.deepStrictEqual(codes({ condition: { codes: [{ system: 'SNOMED', code: '38341003' }, { system: 'ICD10', code: 'I10' }] } }), ['icd-crosswalk']);
  // ICD-10 in the condition list is not rescued by a LOINC lab elsewhere: the condition itself still has no SNOMED code
  assert.ok(codes({ condition: { codes: [{ system: 'ICD10', code: 'I10' }] }, labs: [{ loinc: '8480-6' }] }).includes('condition-without-snomed'));
});

test('words-only and code-free packages are notes, not violations; the system name is read in any spelling', () => {
  assert.deepStrictEqual(codes({ appliesWhen: { conditions: ['diabetes'] } }), ['terms-only']);
  assert.deepStrictEqual(codes({ key: 'composite', includes: ['dm2', 'htn'] }), ['no-codes']);
  assert.deepStrictEqual(codes({ drillCodes: [{ system: 'snomed', code: '1' }, { system: 'RxNorm', code: '2' }] }), []);
  assert.deepStrictEqual(reportFor('x', { a: { rxnorm: ['314077', '979492'] } }).systems, { RxNorm: 2 });
});

test('the command line exits 1 on a violation and 0 on clean content', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cov-'));
  fs.mkdirSync(path.join(dir, 'fhir'));
  fs.writeFileSync(path.join(dir, 'fhir', 'bad.json'), JSON.stringify({ key: 'bad', condition: { codes: [{ system: 'ICD10', code: 'I10' }] } }));
  const run = (d) => spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'coding-coverage.js'), d], { encoding: 'utf8' });
  const bad = run(path.join(dir, 'fhir'));
  assert.strictEqual(bad.status, 1); assert.match(bad.stdout, /VIOLATION condition-without-snomed/);
  assert.strictEqual(run(path.join(__dirname, '..', 'fhir')).status, 0);
});
