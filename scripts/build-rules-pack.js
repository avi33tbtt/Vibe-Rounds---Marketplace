'use strict';
// Shared rule pack for the DM2 and HTN apps. PROTOTYPE. Synthetic data only. Not for clinical use. Every number is a DEMO value: no clinician has reviewed it.
//   node scripts/build-rules-pack.js           write shared/dm2-htn.rules.json and shared/CLINICIAN_REVIEW.md
//   node scripts/build-rules-pack.js --check   write nothing; exit 1 when they are not what the cohort modules in fhir/ now produce
//
// What this is: ONE place that holds the codes, drug classes, thresholds and the decided differences between the case app and the cohort app,
// so that neither app can drift unseen. It is derived from the cohort modules under fhir/cohort/modules (themselves copied byte for byte by
// scripts/import-fhir.js). Both apps copy the pack into market-copy/shared/ (node market-copy-sync.js) and a test in each app compares its own
// definitions with the pack: the cohort app compares its profiles, the case app compares the constants of case-dm-htn.js and terminology.js.
// It is NOT a CCIS artefact: the Studio cannot publish a rule pack yet, and artefact files are never written by hand (docs/PUBLISHING.md).
// Never edit the two generated files by hand: change the cohort module, import again, build again.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const RULES = require('./cohort-rules-file');   // S34.08b: a version 2 module keeps its numbers in a rule pack file

const ROOT = path.join(__dirname, '..');
const OUT_JSON = path.join(ROOT, 'shared', 'dm2-htn.rules.json');
const OUT_MD = path.join(ROOT, 'shared', 'CLINICIAN_REVIEW.md');
const FORMAT = 'vibe-rules-pack/1';
const MODULES = ['dm2', 'htn'];
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

// The differences between the case app and the cohort app that were decided on purpose (docs/CASE_COHORT_PARITY.md section 0 in the cohort app).
const DECISIONS = [
  { id: 'D1', topic: 'HbA1c band edge', rule: 'Bands are <7.0, 7.0 to <8.0, 8.0 to 9.0 (9.0 included) and >9.0.' },
  { id: 'D2', topic: 'HbA1c target', rule: 'Per patient: the normal goal, or the relaxed goal from the relaxed age (at the as-of date), with a latest eGFR below the advanced CKD line or with a coded advanced CKD (ICD-10 N18.4 to N18.6). Age or eGFR unknown: the normal goal.' },
  { id: 'D3', topic: 'HbA1c at goal', rule: 'At goal = at or below the target (7.0 is at goal).' },
  { id: 'D4', topic: 'Blood pressure stage', rule: 'Stage = the higher of the systolic stage and the diastolic stage: stage 2 from 140 or 90, stage 1 from 130 or 80, elevated from systolic 120, otherwise normal. Above 180/120 is a case-app-only label "severe".' },
  { id: 'D5', topic: 'Blood pressure goal', rule: 'Goal 130/80 or, as a setting, 140/90. At goal = systolic and diastolic both strictly below the goal.' }
];

function read(rel) { return fs.readFileSync(path.join(ROOT, rel)); }
function pick(m) {
  return {
    key: m.key,
    conditionCodes: m.condition.codes,
    labs: m.labs.map(l => ({ name: l.name, loinc: l.loinc })),
    drugClasses: m.drugClasses.map(d => ({ name: d.name, rxnorm: d.rxnorm })),
    control: m.control,
    monitoring: m.monitoring,
    safety: m.safety.map(s => { const { message, ...rest } = s; return rest; }),
    complications: (m.complications || []).map(c => ({ name: c.name, codes: c.codes })),
    thresholds: Object.fromEntries(Object.entries(m.thresholds).filter(([k]) => !k.startsWith('_')).map(([k, t]) => [k, { value: t.value, unit: t.unit, ...(t.loinc ? { loinc: t.loinc } : {}), demo: t.demo === true }]))
  };
}

function build(readFn = read) {
  const files = MODULES.map(k => `fhir/cohort/modules/${k}.json`);
  const bytes = files.map(readFn);
  // a version 2 module is joined with its pack (fhir/cohort/modules/rules/<key>.rules.json) so the numbers below are the same as before the split
  const mods = bytes.map((b, i) => {
    const body = JSON.parse(b.toString('utf8'));
    if (!RULES.needsPack(body)) return body;
    const rel = RULES.destRel(MODULES[i]);
    let pb; try { pb = readFn(rel); } catch (e) { pb = undefined; }
    return RULES.join(MODULES[i], body, pb);
  });
  const pack = {
    format: FORMAT,
    id: 'dm2-htn',
    version: '0.2.0',
    status: 'demo',
    review: { reviewer: null, reviewedOn: null, note: 'No clinician has reviewed any value in this pack. Every threshold is a demo value. Do not remove "demo" from a threshold until reviewer and reviewedOn are filled in by a named clinician.' },
    derivedFrom: files.map((f, i) => ({ path: f, sha256: sha(bytes[i]) })),
    decisions: DECISIONS,
    diseases: Object.fromEntries(mods.map(m => [m.key, pick(m)]))
  };
  const json = JSON.stringify(pack, null, 2) + '\n';
  return { json, md: sheet(pack), pack };
}

function sheet(pack) {
  const rows = [];
  for (const [key, d] of Object.entries(pack.diseases)) for (const [name, t] of Object.entries(d.thresholds)) rows.push(`| ${key} | \`${name}\` | ${t.value} | ${t.unit || ''} | ${t.demo ? 'demo' : 'reviewed'} | | |`);
  return `# Clinician review sheet: DM2 and HTN rule pack

**Prototype. Synthetic data only. Not for clinical use.** Generated by \`scripts/build-rules-pack.js\` from \`shared/dm2-htn.rules.json\`. Do not edit by hand.

Status: **no clinician has reviewed anything below.** Pack version ${pack.version}, status \`${pack.status}\`. Reviewer: ${pack.review.reviewer === null ? '_none named_' : pack.review.reviewer}. Date: ${pack.review.reviewedOn === null ? '_none_' : pack.review.reviewedOn}.

A value stops being a demo value only when a named clinician has checked it and the reviewer and date are recorded in the pack. Writing "reviewed" here without that is not review.

## Decisions to confirm

${pack.decisions.map(x => `- [ ] **${x.id} ${x.topic}.** ${x.rule}`).join('\n')}

## Thresholds

| Disease | Threshold | Value | Unit | Status | Reviewer | Date |
|---|---|---|---|---|---|---|
${rows.join('\n')}

## Checklist (from the cohort app, HOW_TO_ADD_A_DISEASE.md)

- [ ] Condition codes include the right patients and exclude look-alikes (for example other types of the disease).
- [ ] Lab codes and units match the source data.
- [ ] Drug classes and their RxNorm codes are complete enough for the question.
- [ ] Goals, bands and the direction of the goal are correct.
- [ ] Monitoring items and their windows are correct.
- [ ] Each safety rule: drug class, lab, comparator, threshold, risk group.
- [ ] Complication codes.
- [ ] Reviewer name and date recorded in the pack before any threshold stops being marked demo.
`;
}

function main() {
  const check = process.argv.includes('--check');
  const { json, md } = build();
  if (check) {
    const bad = [];
    if (!fs.existsSync(OUT_JSON) || fs.readFileSync(OUT_JSON, 'utf8') !== json) bad.push('RULES-STALE shared/dm2-htn.rules.json');
    if (!fs.existsSync(OUT_MD) || fs.readFileSync(OUT_MD, 'utf8') !== md) bad.push('RULES-STALE shared/CLINICIAN_REVIEW.md');
    if (bad.length) { console.error(bad.join('\n') + '\nin plain words: the rule pack is not what the cohort modules now produce. Run: node scripts/build-rules-pack.js'); process.exit(1); }
    console.log('rules pack is current');
    return;
  }
  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  fs.writeFileSync(OUT_JSON, json);
  fs.writeFileSync(OUT_MD, md);
  console.log('shared/dm2-htn.rules.json and shared/CLINICIAN_REVIEW.md written');
}

module.exports = { build, DECISIONS, OUT_JSON, OUT_MD, FORMAT };
if (require.main === module) main();
