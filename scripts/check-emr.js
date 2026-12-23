// Checks emr/: every form against emr/manifest.json (sha256, length, id, version) and its basic shape. No dependencies.
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const KEYS = ['format', 'id', 'version', 'status', 'title', 'contexts', 'sections'];
const FIELD_KEYS = ['id', 'label', 'code', 'record', 'type', 'unit', 'options', 'audience', 'importance', 'chart', 'showWhen', 'calculate', 'rules'];
const TYPES = ['decimal', 'integer', 'string', 'text', 'boolean', 'date', 'choice'];
const RECORDS = ['Observation', 'Condition', 'Procedure', 'Immunization', 'MedicationStatement', 'AllergyIntolerance'];

function shape(form) {
  const errors = [];
  if (form.format !== 'vcei-form/1') errors.push('format is not vcei-form/1');
  if (!['draft', 'active', 'retired'].includes(form.status)) errors.push('unknown status');
  if (!form.title || !Array.isArray(form.contexts) || !Array.isArray(form.sections) || !form.sections.length) errors.push('title, contexts and sections are required');
  for (const k of Object.keys(form)) if (!KEYS.includes(k)) errors.push(`unknown key ${k}`);
  const fields = (form.sections || []).flatMap(s => s.fields || []);
  const ids = new Set(fields.map(f => f.id));
  if (ids.size !== fields.length) errors.push('a field id is used twice');
  for (const f of fields) {
    for (const k of Object.keys(f)) if (!FIELD_KEYS.includes(k)) errors.push(`${f.id}: unknown key ${k}`);
    if (!f.id || !f.label || !TYPES.includes(f.type) || !RECORDS.includes(f.record)) errors.push(`${f.id}: id, label, type or record is wrong`);
    if ((f.type === 'choice') !== Boolean(f.options?.length)) errors.push(`${f.id}: options go with choice only`);
    for (const ref of [f.showWhen?.field, ...Object.values(f.calculate?.inputs || {})]) if (ref && (ref === f.id || !ids.has(ref))) errors.push(`${f.id}: refers to a missing field ${ref}`);
  }
  return errors;
}

function check(root = path.join(__dirname, '..')) {
  if (!fs.existsSync(path.join(root, 'emr'))) return [];
  const problems = [];
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(path.join(root, 'emr/manifest.json'))); } catch (e) { return [`emr/manifest.json: ${e.message}`]; }
  if (manifest.format !== 'vcei-emr-manifest/1' || !Array.isArray(manifest.files)) return ['emr/manifest.json: wrong format'];
  for (const f of manifest.files) {
    const bad = why => problems.push(`${f.path}: ${why}`);
    if (!/^emr\/forms\/[a-z0-9][a-z0-9-]*\/\d+\.\d+\.\d+\.json$/.test(f.path) || f.path !== `emr/forms/${f.id}/${f.version}.json`) { bad('unsafe path, or id and version differ from it'); continue; }
    try {
      const bytes = fs.readFileSync(path.join(root, f.path));
      if (bytes.length !== f.bytes || crypto.createHash('sha256').update(bytes).digest('hex') !== f.sha256) bad('differs from the manifest');
      const form = JSON.parse(bytes);
      if (form.id !== f.id || form.version !== f.version) bad('the form has another id or version');
      shape(form).forEach(bad);
    } catch (e) { bad(e.message); }
  }
  const listed = new Set(['emr/manifest.json', ...manifest.files.map(f => f.path)]);
  const walk = d => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]);
  for (const p of walk('emr')) if (!listed.has(p)) problems.push(`${p}: not in emr/manifest.json`);
  return problems;
}

module.exports = { check };
if (require.main === module) {
  const problems = check();
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log('EMR forms OK');
}
