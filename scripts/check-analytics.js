// Checks fhir/analytics/: each record names analytics the apps have, and catalog.json and fhir/manifest.json list it.
// Run after check.js, which compares checksums. No dependencies.
const fs = require('fs'), path = require('path');

function check(root = path.join(__dirname, '..')) {
  const read = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8')), has = p => fs.existsSync(path.join(root, p));
  const problems = [], catalog = read('catalog.json');
  const roles = new Map(read('fhir/manifest.json').files.map(f => [f.path, f.role]));
  const files = has('fhir/analytics') ? fs.readdirSync(path.join(root, 'fhir/analytics')).sort() : [];
  const caseIds = new Set(catalog.sections.flatMap(s => s.groups.filter(g => g.id === 'analytics').flatMap(g => g.scopes.filter(x => x.id === 'case').flatMap(x => x.entries.map(e => e.id)))));
  const listed = new Map((catalog.analytics || []).map(e => [e.path, e]));
  for (const name of files) {
    const file = `fhir/analytics/${name}`, bad = why => problems.push(`${file}: ${why}`);
    try {
      const r = read(file);
      if (r.format !== 'vcei-analytic/1' || !['case', 'cohort'].includes(r.scope) || name !== `${r.scope}-${r.id}.json` || !/^[a-z0-9-]+\.json$/.test(name)) bad('wrong format, scope, id or file name');
      if (!['draft', 'reviewed'].includes(r.status)) bad('status must be draft or reviewed');
      if (r.status === 'reviewed' && !(r.review?.by?.trim?.() && /^\d{4}-\d{2}-\d{2}$/.test(r.review?.date))) bad('only a draft may lack review.by and review.date');
      if (!r.title || !Array.isArray(r.runsAs) || !r.runsAs.length) { bad('title and runsAs are required'); continue; }
      if (roles.get(file) !== 'analytic') bad('not listed in fhir/manifest.json with role analytic');
      if (r.scope === 'case') {
        for (const id of r.runsAs) if (!caseIds.has(id)) bad(`the Case app has no analytic ${id}`);
        if (r.requires && !has(`fhir/case/profiles/${r.requires}.json`)) bad(`no case content for ${r.requires}`);
      } else {
        const module = `fhir/cohort/modules/${r.requires}.json`;
        if (!r.requires || !has(module)) bad(`no cohort module ${r.requires}`);
        else for (const id of r.runsAs) if (!read(module).analytics.includes(id)) bad(`module ${r.requires} has no analytic ${id}`);
      }
      if (r.form && !has(`fhir/forms/${r.form}/manifest.json`)) bad(`no form ${r.form}`);
      const e = listed.get(file);
      if (!e || e.id !== r.id || e.scope !== r.scope || JSON.stringify(e.runsAs) !== JSON.stringify(r.runsAs)) bad('catalog.json does not list it as it is');
    } catch (e) { bad(e.message); }
  }
  for (const p of listed.keys()) if (!files.includes(path.basename(p))) problems.push(`catalog.json: ${p} does not exist`);
  const forms = has('fhir/forms') ? fs.readdirSync(path.join(root, 'fhir/forms')) : [];
  for (const id of forms) {
    const m = read(`fhir/forms/${id}/manifest.json`), e = (catalog.forms || []).find(x => x.id === id);
    if (!e || e.version !== m.version || JSON.stringify(e.links) !== JSON.stringify(m.links || null)) problems.push(`catalog.json: form ${id} is missing or out of date`);
  }
  return problems;
}

module.exports = { check };
if (require.main === module) {
  const problems = check();
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log('analytics and catalog OK');
}
