// Checks every file in fhir/manifest.json by sha256 and length, and that fhir/ holds no unlisted file.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const files = JSON.parse(fs.readFileSync(path.join(root, 'fhir/manifest.json'))).files;
const walk = d => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]);
const problems = [];
for (const f of files) {
  if (!fs.existsSync(path.join(root, f.path))) { problems.push(`${f.path}: missing`); continue; }
  const b = fs.readFileSync(path.join(root, f.path));
  if (b.length !== f.bytes || crypto.createHash('sha256').update(b).digest('hex') !== f.sha256) problems.push(`${f.path}: differs from the manifest`);
}
const listed = new Set(files.map(f => f.path));
for (const p of walk('fhir')) if (p !== 'fhir/manifest.json' && !listed.has(p)) problems.push(`${p}: not in the manifest`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`${files.length} files OK`);
