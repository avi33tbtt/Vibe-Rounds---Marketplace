'use strict';
// Encyclopedia chunk 4.1 (ENCYCLOPEDIA_PLAN.md section 6, docs/CONVENTIONS.md): internal forms built from elements. Pure, no dependencies.
//   validateForm(object) -> { ok, errors }                    shape of the file alone
//   checkFormAgainstElements(form, elements) -> [problem]     each field against the element it names (kind, input type, unit)
// A form is an ordered list of fields. Each field is one element (`elementId`) asked in one way (`input`). The form lists every
// element it uses under `dependencies` (exact versions), so the index can check they exist. A form holds no codes: codes belong to the
// element (D3). No FHIR Questionnaire is made from it (D2). A composite element has no value, so it cannot be a field.
// Run:  node scripts/form-schema.js <file.json> [...]
// PROTOTYPE. Synthetic data only. Not for clinical use.
const fs = require('fs');

const FORMAT = 'vibe-encyclopedia-form/1';
const TYPE = 'form';
const STATUSES = ['draft', 'reviewed', 'published', 'deprecated'];
const INPUTS = ['number', 'choice', 'yes-no', 'text', 'date-time'];
const INPUT_FOR = { quantity: 'number', coded: 'choice', boolean: 'yes-no', text: 'text', 'date-time': 'date-time' };
const ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
const FIELD_ID = /^[a-z][a-z0-9-]{0,40}$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = v => typeof v === 'string' && v.trim() !== '' && v.length <= 1000;

function validateForm(f) {
  const errors = [];
  const bad = (at, m) => { errors.push(`${at}: ${m}`); };
  const fields = (o, at, required, optional = []) => {
    if (!isObj(o)) { bad(at, 'must be an object'); return false; }
    for (const k of required) if (!(k in o)) bad(`${at}.${k}`, 'is required');
    for (const k of Object.keys(o)) if (!required.includes(k) && !optional.includes(k)) bad(`${at}.${k}`, 'is not a field of this schema');
    return true;
  };
  const text = (v, at) => { if (!isText(v)) bad(at, 'must be non-empty text'); };
  if (!fields(f, 'form', ['format', 'type', 'id', 'version', 'name', 'status', 'dependencies', 'fields', 'governance'], ['description'])) return { ok: false, errors };
  if (f.format !== FORMAT) bad('form.format', `must be "${FORMAT}"`);
  if (f.type !== TYPE) bad('form.type', `must be "${TYPE}"`);
  if (typeof f.id !== 'string' || !ID.test(f.id)) bad('form.id', 'must match the id pattern in docs/CONVENTIONS.md section 2');
  if (typeof f.version !== 'string' || !VERSION.test(f.version)) bad('form.version', 'must be MAJOR.MINOR.PATCH');
  if (!STATUSES.includes(f.status)) bad('form.status', `must be one of: ${STATUSES.join(', ')}`);
  text(f.name, 'form.name');
  if (f.description !== undefined) text(f.description, 'form.description');

  const deps = new Map();
  if (!Array.isArray(f.dependencies) || f.dependencies.length === 0) bad('form.dependencies', 'must list at least one element');
  else f.dependencies.forEach((d, i) => {
    const at = `form.dependencies[${i}]`;
    if (!fields(d, at, ['kind', 'id', 'version'])) return;
    if (d.kind !== 'element') bad(`${at}.kind`, 'must be "element"');
    if (typeof d.id !== 'string' || !ID.test(d.id)) bad(`${at}.id`, 'must be an element id');
    if (typeof d.version !== 'string' || !VERSION.test(d.version)) bad(`${at}.version`, 'must be an exact MAJOR.MINOR.PATCH');
    if (deps.has(d.id)) bad(at, `element ${d.id} is listed twice`);
    deps.set(d.id, d.version);
  });

  const seen = new Set(), used = new Set();
  if (!Array.isArray(f.fields) || f.fields.length === 0) bad('form.fields', 'must list at least one field');
  else f.fields.forEach((x, i) => {
    const at = `form.fields[${i}]`;
    if (!fields(x, at, ['id', 'label', 'elementId', 'input', 'required'], ['unit', 'allowedValues', 'help'])) return;
    if (typeof x.id !== 'string' || !FIELD_ID.test(x.id)) bad(`${at}.id`, 'must be lower-case letters, digits and hyphens');
    else if (seen.has(x.id)) bad(`${at}.id`, `field id ${x.id} is used twice`);
    else seen.add(x.id);
    text(x.label, `${at}.label`);
    if (x.help !== undefined) text(x.help, `${at}.help`);
    if (typeof x.elementId !== 'string' || !deps.has(x.elementId)) bad(`${at}.elementId`, 'must be an element listed in form.dependencies');
    else if (used.has(x.elementId)) bad(`${at}.elementId`, `element ${x.elementId} is asked twice`);
    else used.add(x.elementId);
    if (!INPUTS.includes(x.input)) bad(`${at}.input`, `must be one of: ${INPUTS.join(', ')}`);
    if (typeof x.required !== 'boolean') bad(`${at}.required`, 'must be true or false');
    if (x.unit !== undefined) { text(x.unit, `${at}.unit`); if (x.input !== 'number') bad(`${at}.unit`, 'only a number field has a unit'); }
    if (x.allowedValues !== undefined) {
      if (x.input !== 'choice') bad(`${at}.allowedValues`, 'only a choice field has allowed values');
      else if (!Array.isArray(x.allowedValues) || x.allowedValues.length === 0 || !x.allowedValues.every(isText)) bad(`${at}.allowedValues`, 'must be a non-empty list of text');
    }
    if (x.input === 'choice' && x.allowedValues === undefined) bad(`${at}.allowedValues`, 'a choice field needs its allowed values');
  });
  for (const id of deps.keys()) if (!used.has(id)) bad('form.dependencies', `element ${id} is listed but no field uses it`);

  if (fields(f.governance, 'form.governance', ['provenance', 'license'], ['reviewStatus', 'reviewer'])) {
    text(f.governance.provenance, 'form.governance.provenance'); text(f.governance.license, 'form.governance.license');
    const rs = f.governance.reviewStatus === undefined ? 'draft' : f.governance.reviewStatus;
    if (!['draft', 'reviewed'].includes(rs)) bad('form.governance.reviewStatus', 'must be draft or reviewed');
    if (rs === 'reviewed') text(f.governance.reviewer, 'form.governance.reviewer');
    else if (f.governance.reviewer !== undefined) bad('form.governance.reviewer', 'only a reviewed form has a reviewer');
    if (f.status === 'reviewed' && rs !== 'reviewed') bad('form.status', 'a reviewed status needs governance.reviewStatus "reviewed"');
  }
  return { ok: errors.length === 0, errors };
}

// Each field against the element it names. `elements` is the list from graph-queries load().
function checkFormAgainstElements(form, elements) {
  const problems = [];
  const by = new Map((elements || []).map(e => [`${e.id}@${e.version}`, e]));
  const dep = new Map((form.dependencies || []).map(d => [d.id, d.version]));
  for (const x of form.fields || []) {
    const at = `${form.id} field ${x.id}`;
    const e = by.get(`${x.elementId}@${dep.get(x.elementId)}`);
    if (!e) { problems.push(`${at}: element ${x.elementId} ${dep.get(x.elementId)} not found`); continue; }
    if (!e.value) { problems.push(`${at}: element ${e.id} (${e.kind}) has no value, so it cannot be a field`); continue; }
    const want = INPUT_FOR[e.value.valueType];
    if (x.input !== want) problems.push(`${at}: element ${e.id} has value type ${e.value.valueType}, which needs input "${want}", not "${x.input}"`);
    if (e.value.unit && x.unit !== e.value.unit) problems.push(`${at}: element ${e.id} has unit ${e.value.unit}; the field says ${x.unit === undefined ? 'no unit' : x.unit}`);
    if (!e.value.unit && x.unit !== undefined) problems.push(`${at}: element ${e.id} has no unit; the field says ${x.unit}`);
  }
  return problems;
}

module.exports = { validateForm, checkFormAgainstElements, FORMAT, TYPE, INPUT_FOR };

if (require.main === module) {
  let failed = 0;
  for (const file of process.argv.slice(2)) {
    const r = validateForm(JSON.parse(fs.readFileSync(file, 'utf8')));
    if (!r.ok) { failed++; for (const e of r.errors) console.error(`${file}: ${e}`); } else console.log(`${file}: ok`);
  }
  process.exit(failed ? 1 : 0);
}
