// Sets sha256 and bytes in fhir/manifest.json and catalog.json to match the files, and lists new disease files.
// Run after changing anything under fhir/, then run the checks. emr/manifest.json is not touched.
const fs = require('fs'), path = require('path'), crypto = require('crypto');

// only disease files are added by folder; anything else new is reported by check.js and listed by hand
const ROLES = [
  [/^fhir\/case\/pathways\/[a-z0-9][a-z0-9-]*\.json$/, 'template'],
  [/^fhir\/case\/profiles\/[a-z0-9][a-z0-9-]*\.json$/, 'profile'],
  [/^fhir\/cohort\/modules\/[a-z0-9][a-z0-9-]*\.json$/, 'disease-module'],
  [/^fhir\/cohort\/modules\/rules\/[a-z0-9][a-z0-9-]*\.rules\.json$/, 'disease-rules'],
  [/^fhir\/designs\/[a-z0-9][a-z0-9.-]*\.json$/, 'reference-design'],
  [/^fhir\/navigation\.json$/, 'navigation']
];

function update(root) {
  const full = (p) => path.join(root, p);
  const json = (p) => JSON.parse(fs.readFileSync(full(p), 'utf8'));
  const sums = (p) => { const b = fs.readFileSync(full(p)); return { sha256: crypto.createHash('sha256').update(b).digest('hex'), bytes: b.length }; };
  const save = (p, data, indent) => {
    const text = `${JSON.stringify(data, null, indent)}\n`;
    if (text !== fs.readFileSync(full(p), 'utf8')) { fs.writeFileSync(full(p), text); changed.push(p); }
  };
  const walk = (d) => (fs.existsSync(full(d)) ? fs.readdirSync(full(d), { withFileTypes: true }) : []).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
  const changed = [];

  const manifest = json('fhir/manifest.json');
  const listed = new Set(manifest.files.map((f) => f.path));
  for (const p of walk('fhir').sort()) {
    const role = ROLES.find(([re]) => re.test(p))?.[1];
    if (role && !listed.has(p)) manifest.files.push({ path: p, role });
  }
  const refresh = (f) => { if (fs.existsSync(full(f.path))) Object.assign(f, sums(f.path)); };   // a missing file is left for check.js to report
  manifest.files.forEach(refresh);
  save('fhir/manifest.json', manifest, 2);

  const catalog = json('catalog.json');
  for (const s of catalog.sections) for (const g of s.groups) for (const sc of g.scopes) for (const e of sc.entries) (e.files || []).forEach(refresh);
  save('catalog.json', catalog, 1);
  return changed;
}

module.exports = { update };
if (require.main === module) console.log(update(path.join(__dirname, '..')).join('\n') || 'nothing to change');
