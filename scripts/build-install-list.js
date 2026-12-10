'use strict';
// S7.12b: builds install-list.json from fhir/manifest.json. PROTOTYPE. Synthetic data only. Not for clinical use.
//   node scripts/build-install-list.js            write install-list.json
//   node scripts/build-install-list.js --check    fail if the file is missing, stale, or a listed file is missing or changed
// Listed: Case pathways and profiles, Cohort disease modules (every file of the manifest, once). Not listed: Case and Cohort analytics,
// which live inside the apps (manifest `implementedIn`) or inside a module file, so they have no file of their own to verify.
// Artefacts of ccis-market come in S7.12c. Deterministic: no timestamps. Checksum is read from the file itself and must equal the manifest's.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { validateInstallList, FORMAT } = require('./install-list-schema');

const ROOT = path.join(__dirname, '..');
const OUT = 'install-list.json';
const sha = buf => crypto.createHash('sha256').update(buf).digest('hex');
const UNVERSIONED = 'unversioned';

// Pure. manifest: parsed fhir/manifest.json. read(path) -> Buffer or null. Returns { list, problems }.
function buildInstallList(manifest, read) {
  const problems = [];
  const files = new Map((manifest.files ?? []).map(f => [f.path, f]));
  const listed = new Set();
  const entries = [];
  const entry = (kind, id, version, status, title, file, fits, dataNeeds) => {
    const f = files.get(file);
    const buf = read(file);
    if (!f) { problems.push(`${file}: not in the manifest`); return; }
    if (!buf) { problems.push(`${file}: file is missing`); return; }
    const h = sha(buf);
    if (h !== f.sha256) problems.push(`${file}: checksum differs from the manifest`);
    listed.add(file);
    entries.push({ id, kind, version, status, title, checksum: `sha256:${h}`, path: file, fits, dataNeeds });
  };
  for (const p of manifest.case?.pathways ?? []) {
    const [pathwayFile, profileFile] = [p.files?.find(f => f.includes('/pathways/')), p.files?.find(f => f.includes('/profiles/'))];
    if (pathwayFile) entry('pathway', p.id, UNVERSIONED, p.status, p.title, pathwayFile, ['case'], [...(p.appliesWhen?.minData ?? [])]);
    if (profileFile && !listed.has(profileFile)) entry('profile', path.basename(profileFile, '.json'), UNVERSIONED, 'draft', undefined, profileFile, ['case'], []);
  }
  for (const m of manifest.cohort?.modules ?? []) entry('disease-module', m.key, m.version, m.status, m.title, m.file, ['cohort'], []);
  for (const f of files.keys()) if (!listed.has(f)) problems.push(`${f}: in the manifest but not listed`);
  for (const e of entries) if (e.title === undefined) delete e.title;
  entries.sort((a, b) => (a.kind + a.id < b.kind + b.id ? -1 : 1));
  const list = { format: FORMAT, entries };
  const v = validateInstallList(list);
  if (!v.ok) problems.push(...v.errors);
  return { list, problems };
}

const text = list => JSON.stringify(list, null, 2) + '\n';

function run(root, check) {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'fhir', 'manifest.json'), 'utf8'));
  const read = p => { try { return fs.readFileSync(path.join(root, p)); } catch { return null; } };
  const { list, problems } = buildInstallList(manifest, read);
  const out = path.join(root, OUT);
  if (check) {
    const have = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : null;
    if (have === null) problems.push(`${OUT}: missing; run node scripts/build-install-list.js`);
    else if (have !== text(list)) problems.push(`${OUT}: not current; run node scripts/build-install-list.js`);
  } else if (!problems.length) fs.writeFileSync(out, text(list));
  return { list, problems };
}

if (require.main === module) {
  const check = process.argv.includes('--check');
  const { list, problems } = run(ROOT, check);
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log(`${OUT}: ${check ? 'current' : 'written'} (${list.entries.length} entries)`);
}
module.exports = { buildInstallList, run };
