// Writes catalog.json's `diseases` list from the files in fhir/: per disease, a Case part and a Cohort part. Run after changing content: node scripts/catalog-diseases.js
// A part is null when that app has nothing for the disease. `entries` are keys of the catalog's own entries.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const has = p => fs.existsSync(path.join(root, p));
const list = d => fs.readdirSync(path.join(root, d)).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort();

const catalog = read('catalog.json');
const entries = catalog.sections.flatMap(s => s.groups.flatMap(g => g.scopes.flatMap(sc => sc.entries.map(e => ({ ...e, group: g.id, scope: sc.id })))));
const profiles = list('fhir/case/profiles'), modules = list('fhir/cohort/modules');

// A case analytic belongs to the disease with the longest id that starts its own id ("dm2-htn-bundle" is dm2-htn, not dm2). The rest are general.
const ids = [...new Set([...profiles, ...modules])].sort();
const owner = (id, sep) => ids.map(d => [d, d.replaceAll('-', sep)]).filter(([, p]) => id.startsWith(p + sep)).sort((a, b) => b[1].length - a[1].length).map(([d]) => d)[0];
const keys = (scope, disease, sep) => entries.filter(e => e.group === 'analytics' && e.scope === scope && owner(e.id, sep) === disease).map(e => e.key);

catalog.diseases = ids.map(id => {
  let casePart = null, cohortPart = null, title;
  if (profiles.includes(id)) {
    const file = `fhir/case/profiles/${id}.json`, p = read(file);
    const pathway = entries.find(e => e.group === 'pathways' && e.scope === 'case' && e.id === p.template);
    casePart = { pathway: p.template, profile: id, entries: [...(pathway ? [pathway.key] : []), ...keys('case', id, '-')] };
    title = p.title;
  }
  if (modules.includes(id)) {
    const file = `fhir/cohort/modules/${id}.json`, m = read(file), rules = `fhir/cohort/modules/rules/${id}.rules.json`;
    cohortPart = { module: id, files: [file, ...(has(rules) ? [rules] : [])], ...(m.includes ? { includes: m.includes } : {}), entries: keys('cohort', id, '_') };
    title = m.title;
  }
  return { id, title, case: casePart, cohort: cohortPart };
});
// Forms and the analytics each is connected to.
catalog.forms = (has('fhir/forms') ? fs.readdirSync(path.join(root, 'fhir/forms')).sort() : []).map(id => {
  const m = read(`fhir/forms/${id}/manifest.json`), q = read(`fhir/forms/${id}/questionnaire.json`);
  return { id, version: m.version, status: m.status, title: q.title || id, links: m.links || null };
});
// Analytics published without or beside a form.
const analytics = has('fhir/analytics') ? list('fhir/analytics').map(n => {
  const file = `fhir/analytics/${n}.json`, r = read(file);
  return { path: file, id: r.id, scope: r.scope, title: r.title, disease: r.disease, runsAs: r.runsAs, ...(r.requires ? { requires: r.requires } : {}), ...(r.form ? { form: r.form } : {}) };
}) : [];
if (analytics.length) catalog.analytics = analytics; else delete catalog.analytics;
fs.writeFileSync(path.join(root, 'catalog.json'), JSON.stringify(catalog, null, 1) + '\n');
console.log(`${catalog.diseases.length} diseases written`);
