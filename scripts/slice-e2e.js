'use strict';
// Encyclopedia chunk 8.2 (S7.10b): one scripted run over the diabetes and hypertension slice, step by step.
// PROTOTYPE. Synthetic data only. Not for clinical use.
//   node scripts/slice-e2e.js          print each step: pass, FAIL, NOT REAL (what is only a stand-in) or NOT BUILT (later sub-row)
// Exit 1 only when a built step fails. A step that is not real says so in words; nothing here is marked reviewed.
// Steps (plan 8.2): author, validate (S7.10b1) | analytics, feedback and the closing list of what is not real (S7.10b4) | publish, project (S7.10b2: the same `--check` commands CI runs, run in the repo root given) | internal use, external suggestion (S7.10b3) | analytics, feedback (S7.10b4).
const { validateElement } = require('./element-schema');
const { validateRelationSet } = require('./relation-schema');
const { checkRelations, load: loadForRelations } = require('./check-relations');
const { mappingCoverage } = require('./mapping-coverage');
const { load, buildGraph, fromAvailable } = require('./graph-queries');
const { mapFields } = require('./field-mapping');
const { readSpec, checkAvailable, loadSpecs } = require('./analytics-spec-reader');

const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');

// author: every element file is a valid element and is honest about its state (draft, synthetic, no reviewer, provenance says so).
function stepAuthor({ elements, sets }) {
  const lines = [], problems = [];
  for (const e of elements) {
    const v = validateElement(e);
    if (!v.ok) problems.push(`${e.id}: ${v.errors.join('; ')}`);
    if (e.status !== 'draft') problems.push(`${e.id}: status is ${e.status}, but nothing here has been reviewed`);
    if (!/not reviewed|Synthetic/i.test(`${e.definition} ${e.governance && e.governance.provenance}`)) problems.push(`${e.id}: does not say it is synthetic and not reviewed`);
    for (const c of e.crosswalks || []) if (c.reviewStatus !== 'draft') problems.push(`${e.id}: crosswalk ${c.code} is ${c.reviewStatus}`);
  }
  for (const s of sets) if (s.status !== 'draft') problems.push(`${s.id}: status is ${s.status}`);
  lines.push(`${elements.length} elements and ${sets.length} relation sets written, all draft`);
  return { status: problems.length ? 'fail' : 'pass', lines, problems };
}

// validate: relation sets pass their schema; the relation check has no error or warning; every code is in the system its kind expects;
// every non-composite element is named by a relation, or is listed as a gap in words.
function stepValidate({ elements, sets }) {
  const lines = [], problems = [];
  for (const s of sets) { const v = validateRelationSet(s); if (!v.ok) problems.push(`${s.id}: ${v.errors.join('; ')}`); }
  const rel = checkRelations(loadForRelations(ROOT));
  for (const e of rel.errors) problems.push(`relation check: ${e}`);
  for (const w of rel.warnings) problems.push(`relation check warning: ${w}`);
  const cov = mappingCoverage(elements);
  if (cov.totals.unmapped) problems.push(`${cov.totals.unmapped} element(s) have no code in the expected system`);
  if (cov.totals.wrongSystem) problems.push(`${cov.totals.wrongSystem} element(s) have a code in the wrong system`);
  const named = new Set();
  for (const s of sets) for (const r of s.relations) for (const end of [r.from, r.to]) if (end.kind === 'element') named.add(end.id);
  const unnamed = elements.filter(e => e.kind !== 'composite' && !named.has(e.id)).map(e => e.id).sort();
  lines.push(`${sets.length} relation sets pass their schema; relation check ${rel.errors.length} error(s), ${rel.warnings.length} warning(s)`);
  lines.push(`mapping coverage: ${cov.totals.mapped} mapped, ${cov.totals.unmapped} unmapped, ${cov.totals.wrongSystem} wrong system`);
  lines.push(unnamed.length ? `gap, named by no relation: ${unnamed.join(', ')}` : 'every coded element is named by a relation');
  return { status: problems.length ? 'fail' : 'pass', lines, problems, gaps: unnamed };
}


// Runs one of the repo's own `--check` commands in `root` (the same commands CI runs). Exit 0 = current, 2 = NOT RUN (needs something not here), else stale.
function check(root, script, args = []) {
  const r = spawnSync(process.execPath, [path.join(root, 'scripts', script), ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, VALIDATOR_JAR: '' } });
  const out = `${r.stdout || ''}${r.stderr || ''}`.trim().split('\n').filter(Boolean);
  return { status: r.status, last: out[out.length - 1] || '(no output)' };
}

// publish: the released index, the install list and the catalog are current and their checksums verify.
function stepPublish(root) {
  const lines = [], problems = [];
  for (const [name, script, args] of [['encyclopedia index', 'build-encyclopedia-index.js', ['--check']], ['install list', 'build-install-list.js', ['--check']], ['catalog', 'build-catalog.js', ['--check']]]) {
    const r = check(root, script, args);
    lines.push(`${name}: ${r.last}`);
    if (r.status !== 0) problems.push(`${name} is not current (${r.last})`);
  }
  return { status: problems.length ? 'fail' : 'pass', lines, problems };
}

// project: the native and FHIR packages are current. The HL7 structure check needs a validator jar: without it the step is NOT REAL and says so.
function stepProject(root) {
  const lines = [], problems = [];
  for (const [name, script] of [['native package', 'build-native-package.js'], ['FHIR package', 'build-fhir-package.js']]) {
    const r = check(root, script, ['--check']);
    lines.push(`${name}: ${r.last}`);
    if (r.status !== 0) problems.push(`${name} is not current (${r.last})`);
  }
  const v = check(root, 'check-fhir-structure.js');
  if (v.status === 2) lines.push('NOT REAL: the HL7 validator was not run (no jar here), so the FHIR output is only checked against this repo\'s own projection, not validated');
  else if (v.status === 0) lines.push('HL7 structure check passed');
  else problems.push(`FHIR structure check failed (${v.last})`);
  return { status: problems.length ? 'fail' : (v.status === 2 ? 'not-real' : 'pass'), lines, problems };
}

const SN = 'http://snomed.info/sct', LO = 'http://loinc.org';
// A made-up patient with type 2 diabetes who already has an HbA1c and a creatinine result (codes only, no patient data).
const SAMPLE_PATIENT = [{ system: SN, code: '44054006' }, { system: LO, code: '4548-4' }, { system: LO, code: '2160-0' }];
// A made-up EMR's own field list (field name, codes it carries). A field with no code, an unknown code, or two meanings is never guessed.
const SAMPLE_FIELDS = [
  { field: 'lab.hba1c', codes: [{ system: LO, code: '4548-4' }] },
  { field: 'lab.creatinine', codes: [{ system: LO, code: '2160-0' }] },
  { field: 'lab.ldl', codes: [{ system: LO, code: '13457-7' }] },
  { field: 'dx.type2dm', codes: [{ system: SN, code: '44054006' }] },
  { field: 'lab.mystery', codes: [] },
  { field: 'lab.local-code', codes: [{ system: 'http://example.org/local', code: 'X1' }] },
  { field: 'lab.unlisted', codes: [{ system: LO, code: '99999-9' }] }
];

// internal use: the Case and Cohort side. A patient's codes in, the missing elements out (what a draft slice suggests); drafts are hidden unless asked for.
function stepInternalUse({ elements, sets }) {
  const g = buildGraph({ elements, sets }), lines = [], problems = [];
  const r = fromAvailable(g, SAMPLE_PATIENT, { includeDraft: true });
  const names = r.suggestions.map(x => x.element);
  lines.push(`a type 2 diabetes patient with an HbA1c and a creatinine: ${r.matched.length} elements matched, ${names.length} suggested: ${names.join(', ')}`);
  for (const must of ['ckd.egfr', 'ckd.urine-albumin-creatinine-ratio', 'dm.ldl-cholesterol', 'dm.total-cholesterol', 'dm.fasting-glucose', 'core.blood-pressure']) if (!names.includes(must)) problems.push(`not suggested: ${must}`);
  for (const never of ['dm.hba1c', 'ckd.creatinine', 'dm.metformin', 'htn.lisinopril', 'htn.amlodipine']) if (names.includes(never)) problems.push(`wrongly suggested: ${never}`);
  const hidden = fromAvailable(g, SAMPLE_PATIENT, {});
  if (hidden.suggestions.length) problems.push('draft relations were used without asking for them');
  lines.push('without the draft switch nothing is suggested (all content here is draft)');
  return { status: problems.length ? 'fail' : 'pass', lines, problems, suggested: names };
}

// external suggestion: the outside side. An EMR's field list is mapped to elements by code only. The EMR to VCF route itself is another repo, so the step is NOT REAL here.
function stepExternalSuggestion({ elements }) {
  const rep = mapFields(elements, SAMPLE_FIELDS, {});
  const lines = [], problems = [];
  const by = Object.fromEntries(rep.fields.map(f => [f.field, f]));
  const want = { 'lab.hba1c': 'mapped', 'lab.creatinine': 'mapped', 'lab.ldl': 'mapped', 'dx.type2dm': 'mapped', 'lab.mystery': 'unmapped', 'lab.local-code': 'unmapped', 'lab.unlisted': 'unmapped' };
  for (const [f, st] of Object.entries(want)) if (!by[f] || by[f].status !== st) problems.push(`${f}: expected ${st}, got ${by[f] ? by[f].status : 'nothing'}`);
  lines.push(`an EMR field list of ${rep.fields.length}: ${rep.fields.filter(f => f.status === 'mapped').length} mapped by code, ${rep.fields.filter(f => f.status === 'unmapped').length} unmapped (no code, unknown system or no match), none guessed from a name`);
  lines.push('NOT REAL: the EMR asking VCF for suggestions (EMR to VCF, S5) is another repo and is not run here; only the Marketplace side, mapping an EMR\'s own fields to elements, is');
  return { status: problems.length ? 'fail' : 'not-real', lines, problems };
}

// analytics: the Case and Cohort side. Each analytics spec is read and checked against three made-up code sets (ready, partial, missing); a gap is never filled.
function stepAnalytics({ elements }, root) {
  const lines = [], problems = [];
  const specs = loadSpecs(root);
  if (!specs.length) problems.push('no analytics spec found');
  const held = [{ system: SN, code: '44054006' }], hba1c = [{ system: LO, code: '4548-4' }];
  const cases = [['type 2 diabetes with HbA1c', [...held, ...hba1c], 'ready'], ['HbA1c without the diagnosis', hba1c, 'partial'], ['type 2 diabetes without HbA1c', held, 'missing'], ['fever only', [{ system: SN, code: '386661006' }], 'missing']];
  for (const spec of specs) {
    const plan = readSpec(spec, elements, {});
    if (!plan.ok) { problems.push(`${spec.id}: ${plan.reason} (${(plan.problems || []).join('; ')})`); continue; }
    const got = cases.map(([label, codes, want]) => { const r = checkAvailable(plan.plan, codes, { elements }); if (r.status !== want) problems.push(`${spec.id}, ${label}: expected ${want}, got ${r.status}`); return `${label} ${r.status}`; });
    lines.push(`${spec.id} (${spec.status}): ${got.join('; ')}`);
  }
  const used = new Set(specs.flatMap(sp => sp.inputs.map(i => i.elementId)));
  const unused = elements.filter(e => e.kind !== 'composite' && !used.has(e.id)).length;
  lines.push(`gap: ${specs.length} spec(s) read the slice; ${unused} coded elements feed no analytics spec`);
  return { status: problems.length ? 'fail' : 'pass', lines, problems };
}

// feedback: what happens to a suggestion afterwards (Encyclopedia 6.4 and 6.5) is not built anywhere yet, so the step is NOT REAL and does nothing.
function stepFeedback() {
  return { status: 'not-real', lines: ['NOT REAL: no suggestion response log and no feedback to authors exist yet (Encyclopedia 6.4, 6.5 are not scheduled); nothing is recorded or sent'], problems: [] };
}


function runSlice(data = load(), root = ROOT) {
  const ctx = { elements: data.elements, sets: data.sets };
  const steps = [
    { id: 'author', ...stepAuthor(ctx) },
    { id: 'validate', ...stepValidate(ctx) },
    { id: 'publish', ...stepPublish(root) },
    { id: 'project', ...stepProject(root) },
    { id: 'internal use', ...stepInternalUse(ctx) },
    { id: 'external suggestion', ...stepExternalSuggestion(ctx) },
    { id: 'analytics', ...stepAnalytics(ctx, root) },
    { id: 'feedback', ...stepFeedback() }
  ];
  return { steps, failed: steps.some(s => s.status === 'fail'), notReal: steps.filter(s => s.status === 'not-real').map(s => s.id), notBuilt: steps.filter(s => s.status === 'not-built').map(s => s.id) };
}

function format(rep) {
  const label = { pass: 'pass     ', fail: 'FAIL     ', 'not-real': 'NOT REAL ', 'not-built': 'NOT BUILT' };
  const out = ['Slice end-to-end run (draft, synthetic, nothing reviewed)'];
  for (const s of rep.steps) {
    out.push(`${label[s.status]} ${s.id}`);
    for (const l of s.lines) out.push(`            ${l}`);
    for (const p of s.problems) out.push(`            problem: ${p}`);
  }
  out.push('');
  out.push(rep.failed ? 'RESULT: FAILED' : 'RESULT: passed');
  out.push(`Not real yet: ${rep.notReal.length ? rep.notReal.join(', ') : 'none'}${rep.notBuilt.length ? `; not built: ${rep.notBuilt.join(', ')}` : ''}`);
  return out.join('\n');
}

module.exports = { runSlice, stepAuthor, stepValidate, format };

if (require.main === module) {
  const rep = runSlice();
  console.log(format(rep));
  process.exit(rep.failed ? 1 : 0);
}
