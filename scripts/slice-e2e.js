'use strict';
// Encyclopedia chunk 8.2 (S7.10b): one scripted run over the diabetes and hypertension slice, step by step.
// PROTOTYPE. Synthetic data only. Not for clinical use.
//   node scripts/slice-e2e.js          print each step: pass, FAIL, NOT REAL (what is only a stand-in) or NOT BUILT (later sub-row)
// Exit 1 only when a built step fails. A step that is not real says so in words; nothing here is marked reviewed.
// Steps (plan 8.2): author, validate (S7.10b1) | publish, project (S7.10b2: the same `--check` commands CI runs, run in the repo root given) | internal use, external suggestion (S7.10b3) | analytics, feedback (S7.10b4).
const { validateElement } = require('./element-schema');
const { validateRelationSet } = require('./relation-schema');
const { checkRelations, load: loadForRelations } = require('./check-relations');
const { mappingCoverage } = require('./mapping-coverage');
const { load } = require('./graph-queries');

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

const LATER = [
  ['internal use', 'S7.10b3'], ['external suggestion', 'S7.10b3'], ['analytics', 'S7.10b4'], ['feedback', 'S7.10b4']
];

function runSlice(data = load(), root = ROOT) {
  const ctx = { elements: data.elements, sets: data.sets };
  const steps = [
    { id: 'author', ...stepAuthor(ctx) },
    { id: 'validate', ...stepValidate(ctx) },
    { id: 'publish', ...stepPublish(root) },
    { id: 'project', ...stepProject(root) },
    ...LATER.map(([id, row]) => ({ id, status: 'not-built', lines: [`not built yet (${row})`], problems: [] }))
  ];
  return { steps, failed: steps.some(s => s.status === 'fail') };
}

function format(rep) {
  const label = { pass: 'pass     ', fail: 'FAIL     ', 'not-real': 'NOT REAL ', 'not-built': 'NOT BUILT' };
  const out = ['Slice end-to-end run (draft, synthetic, nothing reviewed)'];
  for (const s of rep.steps) {
    out.push(`${label[s.status]} ${s.id}`);
    for (const l of s.lines) out.push(`            ${l}`);
    for (const p of s.problems) out.push(`            problem: ${p}`);
  }
  return out.join('\n');
}

module.exports = { runSlice, stepAuthor, stepValidate, format };

if (require.main === module) {
  const rep = runSlice();
  console.log(format(rep));
  process.exit(rep.failed ? 1 : 0);
}
