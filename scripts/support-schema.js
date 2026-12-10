'use strict';
// Encyclopedia chunk 4.3, first half (S7.05c1): decision-support packages, as DATA. Pure, no dependencies.
//   validateSupport(object) -> { ok, errors }                    shape of the file alone
//   checkSupportAgainstElements(pkg, elements) -> [problem]      every named element exists at the listed version and has a code of its own
// A package holds rules of three kinds, all expressed on elements (never on codes, never as program text):
//   trigger       elements that, when recorded, prompt a message. Always a suggestion or an indication for assessment, never a confirmed finding.
//   eligibility   `include` (all must be recorded) and `exclude` (none may be recorded) for a message to apply
//   missing-data  when `whenPresent` is recorded, `expect` should be recorded within `withinDays`; if not, the message is a gap prompt
// Each rule carries a plain-words `message`. A message is a prompt to a clinician, not an order. CQL libraries are the second half (c2).
// Run:  node scripts/support-schema.js <file.json> [...]
// PROTOTYPE. Synthetic data only. Not for clinical use.
const fs = require('fs');

const FORMAT = 'vibe-encyclopedia-decision-support/1';
const TYPE = 'decision-support-package';
const STATUSES = ['draft', 'reviewed', 'published', 'deprecated'];
const LABELS = ['suggestion', 'indication-for-assessment'];
const KINDS = ['trigger', 'eligibility', 'missing-data'];
const ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
const RULE_ID = /^[a-z][a-z0-9-]{0,60}$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v, max = 1000) => typeof v === 'string' && v.trim() !== '' && v.length <= max;

function validateSupport(p) {
  const errors = [];
  const bad = (at, m) => { errors.push(`${at}: ${m}`); };
  const fields = (o, at, required, optional = []) => {
    if (!isObj(o)) { bad(at, 'must be an object'); return false; }
    for (const k of required) if (!(k in o)) bad(`${at}.${k}`, 'is required');
    for (const k of Object.keys(o)) if (!required.includes(k) && !optional.includes(k)) bad(`${at}.${k}`, 'is not a field of this schema');
    return true;
  };
  const text = (v, at, max) => { if (!isText(v, max)) bad(at, `must be non-empty text${max ? ` of at most ${max} characters` : ''}`); };
  if (!fields(p, 'package', ['format', 'type', 'id', 'version', 'name', 'status', 'dependencies', 'rules', 'governance'], ['description'])) return { ok: false, errors };
  if (p.format !== FORMAT) bad('package.format', `must be "${FORMAT}"`);
  if (p.type !== TYPE) bad('package.type', `must be "${TYPE}"`);
  if (typeof p.id !== 'string' || !ID.test(p.id)) bad('package.id', 'must match the id pattern in docs/CONVENTIONS.md section 2');
  if (typeof p.version !== 'string' || !VERSION.test(p.version)) bad('package.version', 'must be MAJOR.MINOR.PATCH');
  if (!STATUSES.includes(p.status)) bad('package.status', `must be one of: ${STATUSES.join(', ')}`);
  text(p.name, 'package.name');
  if (p.description !== undefined) text(p.description, 'package.description');

  const deps = new Map();
  if (!Array.isArray(p.dependencies) || p.dependencies.length === 0) bad('package.dependencies', 'must list at least one element');
  else p.dependencies.forEach((d, i) => {
    const at = `package.dependencies[${i}]`;
    if (!fields(d, at, ['kind', 'id', 'version'])) return;
    if (d.kind !== 'element') bad(`${at}.kind`, 'must be "element"');
    if (typeof d.id !== 'string' || !ID.test(d.id)) bad(`${at}.id`, 'must be an element id');
    if (typeof d.version !== 'string' || !VERSION.test(d.version)) bad(`${at}.version`, 'must be an exact MAJOR.MINOR.PATCH');
    if (deps.has(d.id)) bad(at, `element ${d.id} is listed twice`);
    deps.set(d.id, d.version);
  });
  const used = new Set();
  const el = (id, at) => { if (typeof id !== 'string' || !deps.has(id)) bad(at, `element ${JSON.stringify(id)} is not listed in package.dependencies`); else used.add(id); };
  const els = (list, at, nonEmpty) => {
    if (!Array.isArray(list) || (nonEmpty && list.length === 0)) { bad(at, `must be a ${nonEmpty ? 'non-empty ' : ''}list of element ids`); return; }
    list.forEach((id, i) => el(id, `${at}[${i}]`));
    if (new Set(list).size !== list.length) bad(at, 'an element is named twice');
  };

  const seen = new Set();
  if (!Array.isArray(p.rules) || p.rules.length === 0) bad('package.rules', 'must list at least one rule');
  else p.rules.forEach((r, i) => {
    const at = `package.rules[${i}]`;
    if (!isObj(r)) return bad(at, 'must be an object');
    if (!KINDS.includes(r.kind)) return bad(`${at}.kind`, `must be one of: ${KINDS.join(', ')}`);
    if (r.kind === 'trigger') {
      if (!fields(r, at, ['id', 'kind', 'elements', 'label', 'message'])) return;
      els(r.elements, `${at}.elements`, true);
      if (!LABELS.includes(r.label)) bad(`${at}.label`, `must be one of: ${LABELS.join(', ')} (a trigger never confirms a finding)`);
    } else if (r.kind === 'eligibility') {
      if (!fields(r, at, ['id', 'kind', 'message'], ['include', 'exclude'])) return;
      if (r.include === undefined && r.exclude === undefined) bad(at, 'needs include or exclude');
      if (r.include !== undefined) els(r.include, `${at}.include`, true);
      if (r.exclude !== undefined) els(r.exclude, `${at}.exclude`, true);
      if (Array.isArray(r.include) && Array.isArray(r.exclude) && r.include.some(x => r.exclude.includes(x))) bad(at, 'an element is both included and excluded');
    } else {
      if (!fields(r, at, ['id', 'kind', 'whenPresent', 'expect', 'withinDays', 'message'])) return;
      el(r.whenPresent, `${at}.whenPresent`); el(r.expect, `${at}.expect`);
      if (r.whenPresent !== undefined && r.whenPresent === r.expect) bad(at, 'whenPresent and expect must be different elements');
      if (!Number.isInteger(r.withinDays) || r.withinDays < 1 || r.withinDays > 3650) bad(`${at}.withinDays`, 'must be a whole number of days, 1 to 3650');
    }
    if (typeof r.id !== 'string' || !RULE_ID.test(r.id)) bad(`${at}.id`, 'must be lower-case letters, digits and hyphens');
    else if (seen.has(r.id)) bad(`${at}.id`, `rule id ${r.id} is used twice`);
    else seen.add(r.id);
    text(r.message, `${at}.message`, 300);
  });
  for (const id of deps.keys()) if (!used.has(id)) bad('package.dependencies', `element ${id} is listed but no rule uses it`);

  if (fields(p.governance, 'package.governance', ['provenance', 'license'], ['reviewStatus', 'reviewer'])) {
    text(p.governance.provenance, 'package.governance.provenance'); text(p.governance.license, 'package.governance.license');
    const rs = p.governance.reviewStatus === undefined ? 'draft' : p.governance.reviewStatus;
    if (!['draft', 'reviewed'].includes(rs)) bad('package.governance.reviewStatus', 'must be draft or reviewed');
    if (rs === 'reviewed') text(p.governance.reviewer, 'package.governance.reviewer');
    else if (p.governance.reviewer !== undefined) bad('package.governance.reviewer', 'only a reviewed package has a reviewer');
    if (p.status === 'reviewed' && rs !== 'reviewed') bad('package.status', 'a reviewed status needs governance.reviewStatus "reviewed"');
  }
  return { ok: errors.length === 0, errors };
}

// Every element must exist at the listed version, and a composite (no code of its own, never seen in data) cannot be used in a rule.
function checkSupportAgainstElements(p, elements) {
  const problems = [];
  const by = new Map((elements || []).map(e => [`${e.id}@${e.version}`, e]));
  for (const d of p.dependencies || []) {
    const e = by.get(`${d.id}@${d.version}`);
    if (!e) problems.push(`${p.id}: element ${d.id} ${d.version} not found`);
    else if (e.kind === 'composite') problems.push(`${p.id}: element ${d.id} is a composite with no code of its own, so a rule cannot see it in data`);
  }
  return problems;
}

module.exports = { validateSupport, checkSupportAgainstElements, FORMAT, TYPE };

if (require.main === module) {
  let failed = 0;
  for (const file of process.argv.slice(2)) {
    const r = validateSupport(JSON.parse(fs.readFileSync(file, 'utf8')));
    if (!r.ok) { failed++; for (const e of r.errors) console.error(`${file}: ${e}`); } else console.log(`${file}: ok`);
  }
  process.exit(failed ? 1 : 0);
}
