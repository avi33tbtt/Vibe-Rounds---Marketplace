// Checks the shape of pathways, profiles, modules and rule packs, and that catalog.json matches the files.
// Shape only: it cannot tell whether a code or a number is right. Checksums in the manifest: check.js.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { execFileSync } = require('child_process');

const text = (v) => typeof v === 'string' && v.trim() !== '';
const obj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v) => Array.isArray(v) && v.length > 0;
const LOINC = /^(\d{1,7}-\d|000000)$/, DIGITS = /^\d+$/;

function labsAndDrugs(part, where, need) {
  for (const [i, x] of (part.labs ?? []).entries())
    need(obj(x) && text(x.name) && LOINC.test(x.loinc) && text(x.unit), `${where}.labs[${i}] needs name, loinc and unit`);
  for (const [i, x] of (part.drugs ?? []).entries())
    need(obj(x) && text(x.name) && DIGITS.test(x.rxnorm) && x.share >= 0 && x.share <= 1, `${where}.drugs[${i}] needs name, rxnorm and a share from 0 to 1`);
  for (const [i, x] of (part.drugClasses ?? []).entries())
    need(obj(x) && text(x.name) && list(x.rxnorm) && x.rxnorm.every((c) => DIGITS.test(c)), `${where}.drugClasses[${i}] needs name and a list of rxnorm codes`);
}

// either end may be left out (Cohort modules give only a minimum)
function ages(g, need) {
  const ok = (v) => v === undefined || (Number.isInteger(v) && v >= 0 && v <= 130);
  need(ok(g.minAge) && ok(g.maxAge) && !(g.minAge > g.maxAge), 'generator ages are not a valid range');
}

// kind -> (content, file name without .json, need(ok, message), has(path))
const KINDS = {
  'fhir/case/pathways': (c, name, need) => {
    need(c.key === name, 'key must be the file name');
    need(text(c.title) && text(c.status), 'title and status are required');
    need(list(c.appliesWhen?.conditions), 'appliesWhen.conditions is required');
    need(list(c.steps) && c.steps.every((s) => text(s.analytic) && list(s.modes) && typeof s.optional === 'boolean'), 'every step needs analytic, modes and optional');
  },
  'fhir/case/profiles': (c, name, need, has) => {
    need(c.key === name, 'key must be the file name');
    need(text(c.title), 'title is required');
    need(text(c.template) && has(`fhir/case/pathways/${c.template}.json`), 'template must name a pathway');
    need([c.summary, c.charts, c.drillCodes].every(Array.isArray), 'summary, charts and drillCodes must be lists');
    for (const part of ['generator', 'analytic']) if (c[part] !== undefined) { need(obj(c[part]), `${part} must be an object`); if (obj(c[part])) labsAndDrugs(c[part], part, need); }
    if (obj(c.generator)) ages(c.generator, need);
  },
  'fhir/cohort/modules': (c, name, need, has) => {
    need(c.key === name, 'key must be the file name');
    need(/^vibe-rounds-disease-module\/[12]$/.test(c.schema), 'unknown schema');
    need(text(c.title) && text(c.version) && text(c.status), 'title, version and status are required');
    need(list(c.analytics), 'analytics is required');
    if (c.includes !== undefined) return need(list(c.includes) && c.includes.every((d) => has(`fhir/cohort/modules/${d}.json`)), 'includes must name modules');
    need(list(c.condition?.codes) && c.condition.codes.every((x) => text(x.system) && text(x.code)) && list(c.condition.terms), 'condition needs codes and terms');
    need(Array.isArray(c.labs) && (c.labs.length > 0 || (!c.control && !c.bpControl)), 'labs is required (it may be empty only without a control target)');
    need(Array.isArray(c.drugClasses), 'drugClasses must be a list');
    labsAndDrugs(c, 'module', need);
    if (obj(c.generator)) ages(c.generator, need);
    need(c.generator === undefined || obj(c.generator), 'generator must be an object');
  },
  'fhir/cohort/modules/rules': (c, name, need) => {
    need(`${c.id}.rules` === name || c.id === name, 'id must match the file name');
    need(text(c.schema) && text(c.version) && text(c.status), 'schema, version and status are required');
    need(obj(c.thresholds), 'thresholds is required');
  }
};

function check(root = path.join(__dirname, '..')) {
  const problems = [], has = (p) => fs.existsSync(path.join(root, p));
  const json = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
  for (const [dir, rule] of Object.entries(KINDS)) {
    for (const file of has(dir) ? fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith('.json')).sort() : []) {
      const at = `${dir}/${file}`, need = (ok, why) => { if (!ok) problems.push(`${at}: ${why}`); };
      try { rule(json(at), file.slice(0, -5), need, has); } catch (e) { problems.push(`${at}: ${e.message}`); }
    }
  }
  try {
    for (const s of json('catalog.json').sections) for (const g of s.groups) for (const sc of g.scopes) for (const e of sc.entries) for (const f of e.files ?? []) {
      const b = has(f.path) && fs.readFileSync(path.join(root, f.path));
      if (!b || b.length !== f.bytes || crypto.createHash('sha256').update(b).digest('hex') !== f.sha256) problems.push(`catalog.json: ${e.key}: ${f.path} does not match`);
    }
    // rebuild the generated lists in a scratch copy: they must come out as published
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'market-'));
    try {
      for (const p of ['fhir', 'catalog.json', 'scripts/catalog-diseases.js']) fs.cpSync(path.join(root, p), path.join(tmp, p), { recursive: true });
      execFileSync(process.execPath, [path.join(tmp, 'scripts/catalog-diseases.js')], { stdio: 'pipe' });
      const made = JSON.parse(fs.readFileSync(path.join(tmp, 'catalog.json'))), now = json('catalog.json');
      for (const k of ['diseases', 'forms', 'analytics']) if (JSON.stringify(made[k]) !== JSON.stringify(now[k])) problems.push(`catalog.json: ${k} is out of date; run node scripts/catalog-diseases.js`);
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  } catch (e) { problems.push(`catalog.json: could not be checked: ${e.message.split('\n')[0]}`); }
  return problems;
}

module.exports = { check };
if (require.main === module) {
  const problems = check();
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log('content shape OK');
}
