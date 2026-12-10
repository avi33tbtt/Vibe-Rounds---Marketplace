'use strict';
// Encyclopedia chunk 5.1: native package (everything, for internal apps). PROTOTYPE. Synthetic data only. Not for clinical use.
// One generated file, encyclopedia/projections/native/package.json: every artifact the index lists, content copied unchanged,
// with the index checksum of its source file beside it. Never hand-edited (CONVENTIONS section 1). No dates, so the output is repeatable.
//   node scripts/build-native-package.js            write the package
//   node scripts/build-native-package.js --check    write nothing; exit 1 when the package is out of date
// buildNativePackage(entries, readFile) -> { text, problems }; verifyNativePackage(pkg, entries) -> problems (the package matches the index, nothing added or left out).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'encyclopedia', 'projections', 'native', 'package.json');
const FORMAT = 'vibe-native-package/1';
const sha = b => 'sha256:' + crypto.createHash('sha256').update(b).digest('hex');

function buildNativePackage(entries, readFile) {
  const problems = [], artifacts = [];
  for (const e of entries) {
    let bytes;
    try { bytes = readFile(e.path); } catch (x) { problems.push(`${e.path}: cannot be read (${x.message})`); continue; }
    if (sha(bytes) !== e.checksum) { problems.push(`${e.path}: the file does not match the checksum in the index (run build-encyclopedia-index first)`); continue; }
    let content;
    try { content = JSON.parse(bytes.toString('utf8')); } catch (x) { problems.push(`${e.path}: not valid JSON`); continue; }
    artifacts.push({ id: e.id, type: e.type, version: e.version, status: e.status, checksum: e.checksum, content });
  }
  artifacts.sort((a, b) => a.type.localeCompare(b.type) || a.id.localeCompare(b.id) || a.version.localeCompare(b.version, undefined, { numeric: true }));
  const pkg = { format: FORMAT, source: 'encyclopedia/index.json', count: artifacts.length, artifacts };
  return { text: JSON.stringify(pkg, null, 2) + '\n', problems };
}

function verifyNativePackage(pkg, entries) {
  const problems = [];
  if (!pkg || pkg.format !== FORMAT) return [`format must be ${FORMAT}`];
  const key = a => `${a.id}@${a.version}`;
  const have = new Map((pkg.artifacts || []).map(a => [key(a), a]));
  for (const e of entries) {
    const a = have.get(key(e));
    if (!a) { problems.push(`${key(e)} is in the index but not in the package`); continue; }
    if (a.checksum !== e.checksum || a.type !== e.type || a.status !== e.status) problems.push(`${key(e)} differs from its index entry`);
    if (!a.content || a.content.id !== e.id || a.content.version !== e.version) problems.push(`${key(e)} content does not match its id and version`);
  }
  const idx = new Set(entries.map(key));
  for (const k of have.keys()) if (!idx.has(k)) problems.push(`${k} is in the package but not in the index`);
  if (pkg.count !== (pkg.artifacts || []).length) problems.push('count does not match the artifacts listed');
  return problems;
}

module.exports = { buildNativePackage, verifyNativePackage, OUT };

if (require.main === module) {
  const idx = JSON.parse(fs.readFileSync(path.join(ROOT, 'encyclopedia', 'index.json'), 'utf8'));
  const { text, problems } = buildNativePackage(idx.entries, p => fs.readFileSync(path.join(ROOT, p)));
  const extra = problems.length ? [] : verifyNativePackage(JSON.parse(text), idx.entries);
  if (problems.length || extra.length) { for (const p of [...problems, ...extra]) console.error(`NATIVE-INVALID ${p}`); process.exit(1); }
  if (process.argv.includes('--check')) {
    const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (now !== text) { console.error('NATIVE-STALE encyclopedia/projections/native/package.json does not match the index.\nin plain words: run: node scripts/build-native-package.js'); process.exit(1); }
    console.log('native package is current');
  } else { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, text); console.log(`wrote native package (${JSON.parse(text).count} artifacts)`); }
}
