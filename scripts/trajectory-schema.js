'use strict';
// Encyclopedia chunk 4.2 (ENCYCLOPEDIA_PLAN.md sections 4 and 6, docs/CONVENTIONS.md): trajectory definitions, a pathway as ordered steps
// linked to elements and forms. Pure, no dependencies.
//   validateTrajectory(object) -> { ok, errors }                    shape of the file alone
//   checkTrajectoryAgainst(traj, { elements, forms }) -> [problem]  every named element and form exists at the version listed
// A trajectory holds no rules (rules are chunk 4.3). S12.10d2: a step may carry one `code` { system, code, display? } in SNOMED CT or LOINC
// (never ICD or RxNorm; never guessed; not checked against a terminology release). Entry, elements and forms keep their codes in their own files. It says: what may bring a person to it (`entry`, always a suggestion
// or an indication for assessment, never a confirmed finding: an element alone never confirms a pathway), then the steps in order, each
// naming the forms to use and the elements to record, optionally due within some hours. Everything it names is listed in `dependencies`.
// Run:  node scripts/trajectory-schema.js <file.json> [...]
// PROTOTYPE. Synthetic data only. Not for clinical use.
const fs = require('fs');

const FORMAT = 'vibe-encyclopedia-trajectory/1';
const TYPE = 'trajectory-definition';
const STATUSES = ['draft', 'reviewed', 'published', 'deprecated'];
const LABELS = ['suggestion', 'indication-for-assessment'];
const ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
const STEP_ID = /^[a-z][a-z0-9-]{0,40}$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const STEP_SYSTEMS = ['http://snomed.info/sct', 'http://loinc.org'];
const CODE = /^[A-Za-z0-9.-]{1,64}$/;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = v => typeof v === 'string' && v.trim() !== '' && v.length <= 1000;

function validateTrajectory(t) {
  const errors = [];
  const bad = (at, m) => { errors.push(`${at}: ${m}`); };
  const fields = (o, at, required, optional = []) => {
    if (!isObj(o)) { bad(at, 'must be an object'); return false; }
    for (const k of required) if (!(k in o)) bad(`${at}.${k}`, 'is required');
    for (const k of Object.keys(o)) if (!required.includes(k) && !optional.includes(k)) bad(`${at}.${k}`, 'is not a field of this schema');
    return true;
  };
  const text = (v, at) => { if (!isText(v)) bad(at, 'must be non-empty text'); };
  if (!fields(t, 'trajectory', ['format', 'type', 'id', 'version', 'name', 'status', 'dependencies', 'entry', 'steps', 'governance'], ['description', 'requirements'])) return { ok: false, errors };
  if (t.format !== FORMAT) bad('trajectory.format', `must be "${FORMAT}"`);
  if (t.type !== TYPE) bad('trajectory.type', `must be "${TYPE}"`);
  if (typeof t.id !== 'string' || !ID.test(t.id)) bad('trajectory.id', 'must match the id pattern in docs/CONVENTIONS.md section 2');
  if (typeof t.version !== 'string' || !VERSION.test(t.version)) bad('trajectory.version', 'must be MAJOR.MINOR.PATCH');
  if (!STATUSES.includes(t.status)) bad('trajectory.status', `must be one of: ${STATUSES.join(', ')}`);
  text(t.name, 'trajectory.name');
  if (t.description !== undefined) text(t.description, 'trajectory.description');

  const deps = new Map(); // "kind:id" -> version
  if (!Array.isArray(t.dependencies) || t.dependencies.length === 0) bad('trajectory.dependencies', 'must list at least one element or form');
  else t.dependencies.forEach((d, i) => {
    const at = `trajectory.dependencies[${i}]`;
    if (!fields(d, at, ['kind', 'id', 'version'])) return;
    if (!['element', 'form'].includes(d.kind)) bad(`${at}.kind`, 'must be "element" or "form"');
    if (typeof d.id !== 'string' || !ID.test(d.id)) bad(`${at}.id`, 'must be an id');
    if (typeof d.version !== 'string' || !VERSION.test(d.version)) bad(`${at}.version`, 'must be an exact MAJOR.MINOR.PATCH');
    const k = `${d.kind}:${d.id}`;
    if (deps.has(k)) bad(at, `${d.kind} ${d.id} is listed twice`);
    deps.set(k, d.version);
  });
  const used = new Set();
  const refs = (list, kind, at) => {
    if (!Array.isArray(list)) { bad(at, `must be a list of ${kind} ids`); return; }
    for (const id of list) {
      if (typeof id !== 'string' || !deps.has(`${kind}:${id}`)) bad(at, `${kind} ${JSON.stringify(id)} is not listed in trajectory.dependencies`);
      else used.add(`${kind}:${id}`);
    }
    if (new Set(list).size !== list.length) bad(at, `a ${kind} is named twice`);
  };

  if (fields(t.entry, 'trajectory.entry', ['elements', 'label'])) {
    refs(t.entry.elements, 'element', 'trajectory.entry.elements');
    if (Array.isArray(t.entry.elements) && t.entry.elements.length === 0) bad('trajectory.entry.elements', 'must name at least one element');
    if (!LABELS.includes(t.entry.label)) bad('trajectory.entry.label', `must be one of: ${LABELS.join(', ')} (an entry element never confirms a pathway)`);
  }

  const seen = new Set();
  if (!Array.isArray(t.steps) || t.steps.length === 0) bad('trajectory.steps', 'must list at least one step');
  else t.steps.forEach((s, i) => {
    const at = `trajectory.steps[${i}]`;
    if (!fields(s, at, ['id', 'label'], ['forms', 'elements', 'dueWithinHours', 'optional', 'code'])) return;
    if (typeof s.id !== 'string' || !STEP_ID.test(s.id)) bad(`${at}.id`, 'must be lower-case letters, digits and hyphens');
    else if (seen.has(s.id)) bad(`${at}.id`, `step id ${s.id} is used twice`);
    else seen.add(s.id);
    text(s.label, `${at}.label`);
    if (s.forms !== undefined) refs(s.forms, 'form', `${at}.forms`);
    if (s.elements !== undefined) refs(s.elements, 'element', `${at}.elements`);
    if (!(s.forms && s.forms.length) && !(s.elements && s.elements.length)) bad(at, 'a step must name at least one form or element');
    if (s.dueWithinHours !== undefined && (!Number.isInteger(s.dueWithinHours) || s.dueWithinHours < 1 || s.dueWithinHours > 8760)) bad(`${at}.dueWithinHours`, 'must be a whole number of hours, 1 to 8760');
    if (s.code !== undefined && fields(s.code, `${at}.code`, ['system', 'code'], ['display'])) {
      if (!STEP_SYSTEMS.includes(s.code.system)) bad(`${at}.code.system`, `must be SNOMED CT or LOINC: ${STEP_SYSTEMS.join(' or ')}`);
      if (typeof s.code.code !== 'string' || !CODE.test(s.code.code)) bad(`${at}.code.code`, 'is not a usable code');
      if (s.code.display !== undefined && !(isText(s.code.display) && s.code.display.length <= 200)) bad(`${at}.code.display`, 'must be non-empty text of at most 200 characters');
    }
    if (s.optional !== undefined && typeof s.optional !== 'boolean') bad(`${at}.optional`, 'must be true or false');
  });
  // S7.11c: optional data needs and their rhythm, the same fields as a slice requirement (scripts/slice-schema.js)
  if (t.requirements !== undefined) {
    if (!Array.isArray(t.requirements) || t.requirements.length === 0) bad('trajectory.requirements', 'must be a non-empty list when present');
    else {
      const asked = new Set();
      t.requirements.forEach((q, i) => {
        const at = `trajectory.requirements[${i}]`;
        if (!fields(q, at, ['element', 'atLeast'], ['everyHours', 'withinHours', 'note'])) return;
        if (!deps.has(`element:${q.element}`)) bad(`${at}.element`, 'is not listed in trajectory.dependencies');
        else if (asked.has(q.element)) bad(`${at}.element`, 'is asked for twice');
        asked.add(q.element);
        if (!Number.isInteger(q.atLeast) || q.atLeast < 1 || q.atLeast > 1000) bad(`${at}.atLeast`, 'must be a whole number from 1 to 1000');
        for (const k of ['everyHours', 'withinHours']) if (k in q && !(typeof q[k] === 'number' && q[k] > 0 && q[k] <= 8760)) bad(`${at}.${k}`, 'must be a number of hours above 0 and up to 8760');
        if ('note' in q) text(q.note, `${at}.note`);
      });
    }
  }
  for (const k of deps.keys()) if (!used.has(k)) bad('trajectory.dependencies', `${k.replace(':', ' ')} is listed but nothing uses it`);

  if (fields(t.governance, 'trajectory.governance', ['provenance', 'license'], ['reviewStatus', 'reviewer'])) {
    text(t.governance.provenance, 'trajectory.governance.provenance'); text(t.governance.license, 'trajectory.governance.license');
    const rs = t.governance.reviewStatus === undefined ? 'draft' : t.governance.reviewStatus;
    if (!['draft', 'reviewed'].includes(rs)) bad('trajectory.governance.reviewStatus', 'must be draft or reviewed');
    if (rs === 'reviewed') text(t.governance.reviewer, 'trajectory.governance.reviewer');
    else if (t.governance.reviewer !== undefined) bad('trajectory.governance.reviewer', 'only a reviewed trajectory has a reviewer');
    if (t.status === 'reviewed' && rs !== 'reviewed') bad('trajectory.status', 'a reviewed status needs governance.reviewStatus "reviewed"');
  }
  return { ok: errors.length === 0, errors };
}

// Every element and form the trajectory names must exist in the encyclopedia at the version listed.
function checkTrajectoryAgainst(t, { elements = [], forms = [] } = {}) {
  const problems = [];
  const have = { element: new Set(elements.map(e => `${e.id}@${e.version}`)), form: new Set(forms.map(f => `${f.id}@${f.version}`)) };
  for (const d of t.dependencies || []) if (!have[d.kind] || !have[d.kind].has(`${d.id}@${d.version}`)) problems.push(`${t.id}: ${d.kind} ${d.id} ${d.version} not found`);
  return problems;
}

module.exports = { validateTrajectory, checkTrajectoryAgainst, FORMAT, TYPE };

if (require.main === module) {
  let failed = 0;
  for (const file of process.argv.slice(2)) {
    const r = validateTrajectory(JSON.parse(fs.readFileSync(file, 'utf8')));
    if (!r.ok) { failed++; for (const e of r.errors) console.error(`${file}: ${e}`); } else console.log(`${file}: ok`);
  }
  process.exit(failed ? 1 : 0);
}
