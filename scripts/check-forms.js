// Checks each package in fhir/forms/: manifest, resource shape, code format, review status and the main manifest.
// Code checks are offline (format and check digit). They do not prove a code exists or means what the text says.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

function luhn(code) {   // LOINC: digits, hyphen, mod 10 check digit
  const m = /^(\d{1,7})-(\d)$/.exec(code);
  if (!m) return false;
  const sum = [...m[1]].reverse().reduce((t, d, i) => { const n = Number(d) * (i % 2 ? 1 : 2); return t + (n > 9 ? n - 9 : n); }, 0);
  return (10 - sum % 10) % 10 === Number(m[2]);
}
const D = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]];
const P = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
const verhoeff = code => /^\d{6,18}$/.test(code) && [...code].reverse().reduce((c, d, i) => D[c][P[i % 8][Number(d)]], 0) === 0;
const CODES = { 'urn:vcei:uncoded': c => c === '000000', 'http://loinc.org': luhn, 'http://snomed.info/sct': verhoeff, 'http://www.nlm.nih.gov/research/umls/rxnorm': c => /^\d{1,10}$/.test(c), 'http://hl7.org/fhir/sid/icd-10': c => /^[A-Z]\d{2}(\.[0-9A-Z]{1,4})?$/.test(c) };

// Every {system, code} under `code` or `coding` keys, except units.
function codings(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  for (const [k, v] of Object.entries(node)) {
    if (k === 'code' || k === 'coding') for (const c of [].concat(v)) if (c && typeof c === 'object' && 'system' in c && c.system !== 'http://unitsofmeasure.org') out.push(c);
    codings(v, out);
  }
  return out;
}

// The analytics a form is connected to must be published files, listed with the role each app installs.
function checkLinks(root, main, links) {
  const out = [], key = /^[a-z0-9][a-z0-9-]{0,39}$/;
  const get = (p, role) => {
    if (main.get(p)?.role !== role || !fs.existsSync(path.join(root, p))) { out.push(`links: ${p} is not listed with role ${role}`); return null; }
    return JSON.parse(fs.readFileSync(path.join(root, p)));
  };
  if (!links || !(links.case || links.cohort) || Object.keys(links).some(k => k !== 'case' && k !== 'cohort')) return ['links: name case, cohort or both'];
  const { case: c, cohort: h } = links;
  if (c) {
    if (!key.test(c.pathway) || !key.test(c.profile)) out.push('links: bad case key');
    else {
      get(`fhir/case/pathways/${c.pathway}.json`, 'template');
      const profile = get(`fhir/case/profiles/${c.profile}.json`, 'profile');
      if (profile && profile.template !== c.pathway) out.push('links: the profile runs another pathway');
    }
  }
  if (h) {
    if (!key.test(h.module)) out.push('links: bad cohort key');
    else {
      const module = get(`fhir/cohort/modules/${h.module}.json`, 'disease-module');
      if (module?.rules) get(`fhir/cohort/modules/rules/${h.module}.rules.json`, 'disease-rules');
    }
  }
  return out;
}

function check(root = path.join(__dirname, '..')) {
  const problems = [], forms = path.join(root, 'fhir/forms');
  if (!fs.existsSync(forms)) return problems;
  const main = new Map(JSON.parse(fs.readFileSync(path.join(root, 'fhir/manifest.json'))).files.map(f => [f.path, f]));
  for (const name of fs.readdirSync(forms)) {
    const dir = path.join(forms, name), bad = why => problems.push(`fhir/forms/${name}: ${why}`);
    try {
      const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json')));
      if (m.format !== 'vcei-package/1' || m.id !== name || !/^\d+\.\d+\.\d+$/.test(m.version) || !Array.isArray(m.files) || !m.files.length) bad('manifest: wrong format, id, version or files');
      if (!['draft', 'reviewed', 'published'].includes(m.status)) bad('status must be draft, reviewed or published');
      if (m.status !== 'draft' && !(m.review?.by?.trim() && /^\d{4}-\d{2}-\d{2}$/.test(m.review?.date))) bad('only a draft may lack review.by and review.date');
      const listed = new Set(['manifest.json']);
      for (const f of m.files ?? []) {
        if (!/^[a-z0-9-]+\.json$/.test(f.path)) { bad(`unsafe file name ${f.path}`); continue; }
        listed.add(f.path);
        const bytes = fs.readFileSync(path.join(dir, f.path));
        if (sha(bytes) !== f.sha256 || bytes.length !== f.bytes) bad(`${f.path} differs from the package manifest`);
        const r = JSON.parse(bytes);
        const type = { questionnaire: 'Questionnaire', rules: 'PlanDefinition' }[f.role];
        if (!type || r.resourceType !== type) bad(`${f.path}: role ${f.role} does not fit ${r.resourceType}`);
        if (!['draft', 'active'].includes(r.status)) bad(`${f.path}: status is missing or unknown`);
        if (m.status === 'draft' && r.status !== 'draft') bad(`${f.path}: a draft package holds only draft resources`);
        if (type === 'Questionnaire' && !(Array.isArray(r.item) && r.item.length)) bad(`${f.path}: no items`);
        for (const a of type === 'PlanDefinition' ? r.action ?? [] : []) if (!a.textEquivalent || !a.condition?.[0]?.expression?.expression) bad(`${f.path}: rule ${a.id} needs a review label and a condition`);
        for (const c of codings(r)) if (!CODES[c.system]?.(String(c.code))) bad(`${f.path}: bad or uncheckable code ${c.system}|${c.code}`);
      }
      if (m.links !== undefined) for (const why of checkLinks(root, main, m.links)) bad(why);
      for (const file of fs.readdirSync(dir)) {
        if (!listed.has(file)) bad(`${file} is not in the package manifest`);
        const entry = main.get(`fhir/forms/${name}/${file}`), bytes = fs.readFileSync(path.join(dir, file));
        if (!entry || entry.sha256 !== sha(bytes)) bad(`${file} is not listed correctly in fhir/manifest.json`);
      }
    } catch (e) { bad(e.message); }
  }
  return problems;
}

module.exports = { check, luhn, verhoeff };
if (require.main === module) {
  const problems = check();
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log('forms OK');
}
