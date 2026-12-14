'use strict';
// Shared DM2/HTN rule pack: current, repeatable, honest about review status, and consistent with the cohort modules it is derived from.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { build, OUT_JSON, OUT_MD } = require('../scripts/build-rules-pack');

const root = path.join(__dirname, '..');
const RULES = require('../scripts/cohort-rules-file');
const mod = k => {   // the joined module: a split one takes its numbers from its rule pack (S34.08d3)
  const body = JSON.parse(fs.readFileSync(path.join(root, 'fhir', 'cohort', 'modules', `${k}.json`), 'utf8'));
  return RULES.join(k, body, RULES.needsPack(body) ? fs.readFileSync(path.join(root, RULES.destRel(k))) : undefined);
};

test('the committed pack and review sheet are current and repeatable', () => {
  const a = build(), b = build();
  assert.strictEqual(a.json, b.json);
  assert.strictEqual(fs.readFileSync(OUT_JSON, 'utf8'), a.json);
  assert.strictEqual(fs.readFileSync(OUT_MD, 'utf8'), a.md);
});

test('no value is marked reviewed and no reviewer is named', () => {
  const { pack } = build();
  assert.strictEqual(pack.status, 'demo');
  assert.strictEqual(pack.review.reviewer, null);
  assert.strictEqual(pack.review.reviewedOn, null);
  for (const d of Object.values(pack.diseases)) for (const t of Object.values(d.thresholds)) assert.strictEqual(t.demo, true);
});

test('the pack carries the decided parity rules (9.0 edge, per-patient target, either-reading stage, 140/90)', () => {
  const { pack } = build();
  const dm2 = pack.diseases.dm2, htn = pack.diseases.htn;
  assert.deepStrictEqual(dm2.control.bands, ['<7.0', '7.0 to <8.0', '8.0 to 9.0', '>9.0']);
  assert.deepStrictEqual(dm2.control.inclusiveEdges, ['hba1cBand3']);
  assert.strictEqual(dm2.control.goalInclusive, true);
  assert.strictEqual(dm2.control.individualGoal.relaxedGoalThreshold, 'hba1cGoalRelaxed');
  assert.strictEqual(dm2.thresholds.hba1cGoal.value, 7);
  assert.strictEqual(dm2.thresholds.hba1cGoalRelaxed.value, 8);
  assert.strictEqual(dm2.thresholds.relaxedAge.value, 75);
  assert.strictEqual(dm2.thresholds.advancedCkdEgfr.value, 30);
  assert.deepStrictEqual(htn.control.bandThresholds2, [null, 'dbpStage1', 'dbpStage2']);
  assert.strictEqual(htn.control.altGoal.label, '140/90');
  assert.strictEqual(htn.thresholds.sbpGoalRelaxed.value, 140);
  assert.strictEqual(htn.thresholds.dbpGoalRelaxed.value, 90);
  assert.deepStrictEqual(pack.decisions.map(x => x.id), ['D1', 'D2', 'D3', 'D4', 'D5']);
});

test('every threshold of the cohort modules is in the pack, with the same value', () => {
  const { pack } = build();
  for (const k of ['dm2', 'htn']) {
    const m = mod(k);
    for (const [name, t] of Object.entries(m.thresholds).filter(([n]) => !n.startsWith('_'))) assert.strictEqual(pack.diseases[k].thresholds[name].value, t.value, `${k}.${name}`);
    assert.deepStrictEqual(pack.diseases[k].conditionCodes, m.condition.codes);
    assert.deepStrictEqual(pack.diseases[k].drugClasses.map(d => d.rxnorm), m.drugClasses.map(d => d.rxnorm));
  }
});

test('the pack records the checksum of the modules it was derived from', () => {
  const { pack } = build();
  for (const f of pack.derivedFrom) assert.match(f.sha256, /^[0-9a-f]{64}$/);
  assert.deepStrictEqual(pack.derivedFrom.map(f => f.path), ['fhir/cohort/modules/dm2.json', 'fhir/cohort/modules/htn.json']);
});
