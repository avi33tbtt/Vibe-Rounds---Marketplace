'use strict';
// Encyclopedia chunk 2.5: the mapping coverage report. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const path = require('path');
const { mappingCoverage } = require('../scripts/mapping-coverage');
const { load } = require('../scripts/graph-queries');

const SCT = 'http://snomed.info/sct', LN = 'http://loinc.org', ICD = 'http://hl7.org/fhir/sid/icd-10';
const el = (id, kind, codes, crosswalks) => ({ id, kind, status: 'draft', anchor: { codes }, ...(crosswalks ? { crosswalks } : {}) });
const rep = r => Object.fromEntries(r.elements.map(e => [e.id, e]));

test('real elements: states and totals add up, composites are not counted as unmapped', () => {
  const r = mappingCoverage(load().elements), by = rep(r);
  assert.strictEqual(r.totals.mapped + r.totals.unmapped + r.totals.wrongSystem + r.totals.composite, r.totals.elements);
  assert.strictEqual(by['dm.hba1c'].state, 'mapped');
  assert.strictEqual(by['dm.core'].state, 'composite');
  assert.strictEqual(r.totals.unmapped, 0);
  assert.deepStrictEqual(r.bySystem.snomed.missing, []);
  assert.ok(r.bySystem.icd10 === undefined && r.bySystem['icd-10'].crosswalked.includes('htn.hypertension'));
  assert.ok(by['htn.hypertension'].gaps.includes('draft-crosswalks-only'));
});

test('planted faults: no code, wrong system, condition without ICD-10 are all shown', () => {
  const r = mappingCoverage([
    el('t.none', 'observation', []),
    el('t.wrong', 'condition', [{ system: LN, code: '1-1' }]),
    el('t.noicd', 'condition', [{ system: SCT, code: '1' }]),
    el('t.ok', 'condition', [{ system: SCT, code: '2' }], [{ system: ICD, code: 'A00', reviewStatus: 'reviewed' }]),
  ]), by = rep(r);
  assert.deepStrictEqual(['t.none', 't.wrong', 't.noicd', 't.ok'].map(i => by[i].state), ['unmapped', 'wrong-system', 'mapped', 'mapped']);
  assert.ok(by['t.noicd'].gaps.includes('no-icd-crosswalk'));
  assert.deepStrictEqual(by['t.ok'].gaps, []);
  assert.deepStrictEqual(r.bySystem.snomed.missing, ['t.wrong']);
  assert.deepStrictEqual(r.bySystem.loinc.missing, ['t.none']);
});

test('command line: report runs; --strict fails only when something is unmapped', () => {
  const run = (...a) => spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'mapping-coverage.js'), ...a], { encoding: 'utf8' });
  const ok = run('--strict');
  assert.strictEqual(ok.status, 0);
  assert.match(ok.stdout, /Mapping coverage/);
  assert.ok(JSON.parse(run('--json').stdout).totals.elements > 0);
});
