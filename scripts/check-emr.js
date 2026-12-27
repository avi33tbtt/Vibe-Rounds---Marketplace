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

// emr/links.json: each entry names a published form version and analytics that fhir/manifest.json checksums.
function checkLinks(root, manifest) {
  const problems = [], bad = why => problems.push(`emr/links.json: ${why}`);
  try {
    const links = JSON.parse(fs.readFileSync(path.join(root, 'emr/links.json')));
    if (links.format !== 'vcei-emr-links/1' || !Array.isArray(links.forms)) return ['emr/links.json: wrong format'];
    const analytics = new Set(JSON.parse(fs.readFileSync(path.join(root, 'fhir/manifest.json'))).files.filter(f => f.role === 'analytic').map(f => f.path));
    for (const e of links.forms) {
      if (!manifest.files.some(f => f.id === e.id && f.version === e.version)) bad(`no form ${e.id} ${e.version}`);
      if (!Array.isArray(e.analytics) || !e.analytics.length) bad(`${e.id}: no analytics`);
      else for (const p of e.analytics) if (!analytics.has(p)) bad(`${e.id}: ${p} is not a listed analytic`);
    }
  } catch (e) { bad(e.message); }
  return problems;
}

// emr/reviews.json: who says they reviewed a published form version, and when. The name is not verified.
function checkReviews(root, manifest) {
  const problems = [], bad = why => problems.push(`emr/reviews.json: ${why}`), seen = new Set();
  try {
    const file = JSON.parse(fs.readFileSync(path.join(root, 'emr/reviews.json')));
    if (file.format !== 'vcei-emr-reviews/1' || !Array.isArray(file.reviews)) return ['emr/reviews.json: wrong format'];
    for (const r of file.reviews) {
      if (!manifest.files.some(f => f.id === r.id && f.version === r.version)) bad(`no form ${r.id} ${r.version}`);
      if (!(typeof r.by === 'string' && r.by.trim() && /^\d{4}-\d{2}-\d{2}$/.test(r.date))) bad(`${r.id} ${r.version}: by and date are required`);
      if (seen.has(`${r.id} ${r.version}`)) bad(`${r.id} ${r.version} is listed twice`);
      seen.add(`${r.id} ${r.version}`);
    }
  } catch (e) { bad(e.message); }
  return problems;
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
  if (fs.existsSync(path.join(root, 'emr/links.json'))) problems.push(...checkLinks(root, manifest));
  if (fs.existsSync(path.join(root, 'emr/reviews.json'))) problems.push(...checkReviews(root, manifest));
  const listed = new Set(['emr/manifest.json', 'emr/links.json', 'emr/reviews.json', ...manifest.files.map(f => f.path)]);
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
