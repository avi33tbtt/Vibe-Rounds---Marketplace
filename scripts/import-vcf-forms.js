'use strict';
// S7.07b: publish RELEASED VCF forms (and the released package that lists them) under fhir/vcf/. PROTOTYPE. Synthetic data only. Not for clinical use.
//   node scripts/import-vcf-forms.js --vcf-app <checkout>            copy released forms and packages byte for byte, write fhir/vcf/manifest.json
//   node scripts/import-vcf-forms.js --vcf-app <checkout> --check    the same, in memory: exit 1 if fhir/vcf/ is not exactly what the checkout would give
//   node scripts/import-vcf-forms.js --verify                          no checkout needed (CI): every file in the manifest is there and hashes to it, no file is unlisted
// Separate from import-fhir.js on purpose (owner 2026-12-10): only what VCF has RELEASED (released/forms/<id>/<n>.json, released/packages/<id>/<n>.json).
// Drafts and anything from VCC are never read. No network, no dates in the output: the same checkout gives the same bytes. The git commit of the
// checkout is recorded and it must be clean (no changed files) unless --allow-dirty is given (tests only).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT = 'fhir/vcf';
const REPO = 'avi33tbtt/VibeRounds-Context-Forms---VCF';
const FORMAT = 'vibe-market-vcf-forms/1';
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const kinds = { forms: 'form', packages: 'package' };

// every released file of a VCF checkout: [{ rel: 'forms/hba1c/1.json', role }]
function listReleased(vcf) {
  const out = [];
  for (const [dir, role] of Object.entries(kinds)) {
    const base = path.join(vcf, 'released', dir);
    if (!fs.existsSync(base)) continue;
    for (const id of fs.readdirSync(base).sort()) {
      const d = path.join(base, id);
      if (!fs.statSync(d).isDirectory()) continue;
      for (const f of fs.readdirSync(d).sort()) if (/^[1-9][0-9]*\.json$/.test(f)) out.push({ rel: `${dir}/${id}/${f}`, role, id, version: parseInt(f, 10), src: path.join(d, f) });
    }
  }
  return out;
}
function gitHead(vcf, allowDirty) {
  const git = a => execFileSync('git', ['-C', vcf, ...a], { encoding: 'utf8' }).trim();
  const commit = git(['rev-parse', 'HEAD']);
  if (!allowDirty && git(['status', '--porcelain', '--', 'released'])) throw new Error('the checkout has uncommitted changes under released/; commit them first');
  return commit;
}
// pure: -> { files: Map(path -> Buffer), manifest }
function build(vcf, commit) {
  const files = new Map(), list = [];
  for (const x of listReleased(vcf)) {
    const bytes = fs.readFileSync(x.src), p = `${OUT}/${x.rel}`;
    let doc; try { doc = JSON.parse(bytes.toString('utf8')); } catch (e) { throw new Error(`${x.rel}: not JSON`); }
    if (x.role === 'form' && doc.status !== 'released') throw new Error(`${x.rel}: status is "${doc.status}", only released forms are imported`);
    files.set(p, bytes);
    list.push({ path: p, role: x.role, id: x.id, version: x.version, sha256: sha(bytes), bytes: bytes.length, source: { repo: REPO, commit, path: `released/${x.rel}` } });
  }
  const manifest = { format: FORMAT, notice: 'Synthetic demo content. Released VCF forms only, copied byte for byte. Not for clinical use.', source: { repo: REPO, commit }, files: list };
  return { files, manifest };
}
const text = m => JSON.stringify(m, null, 2) + '\n';

// pure: faults of the folder against its manifest. read(p) -> Buffer|null ; names = every file under fhir/vcf (relative to the repo root)
function verify(manifest, read, names) {
  const faults = [];
  if (!manifest || manifest.format !== FORMAT || !Array.isArray(manifest.files)) return [{ code: 'VCF-MANIFEST', message: 'fhir/vcf/manifest.json is missing or not in format ' + FORMAT }];
  const listed = new Set();
  for (const f of manifest.files) {
    listed.add(f.path);
    const b = read(f.path);
    if (!b) faults.push({ code: 'VCF-FILE-MISSING', message: `${f.path} is named in the manifest but is not there` });
    else if (sha(b) !== f.sha256 || b.length !== f.bytes) faults.push({ code: 'VCF-FILE-CHANGED', message: `${f.path} does not match its checksum in the manifest; re-import it, do not edit it` });
  }
  for (const n of names) if (n !== `${OUT}/manifest.json` && !listed.has(n)) faults.push({ code: 'VCF-FILE-UNLISTED', message: `${n} is under fhir/vcf/ but not in the manifest` });
  return faults;
}
function walk(dir, rel = '') {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).sort().flatMap(n => { const p = path.join(dir, n), r = rel ? `${rel}/${n}` : n; return fs.statSync(p).isDirectory() ? walk(p, r) : [r]; });
}
const names = root => walk(path.join(root, OUT)).map(n => `${OUT}/${n}`);

function main(argv) {
  const has = f => argv.includes(f), val = f => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : null; };
  if (has('--verify')) {
    const mp = path.join(ROOT, OUT, 'manifest.json');
    if (!fs.existsSync(mp)) { console.log('fhir/vcf: no released VCF forms imported yet (nothing to verify)'); return 0; }
    const f = verify(JSON.parse(fs.readFileSync(mp, 'utf8')), p => { try { return fs.readFileSync(path.join(ROOT, p)); } catch { return null; } }, names(ROOT));
    for (const x of f) console.error(`${x.code} ${x.message}`);
    if (!f.length) console.log('fhir/vcf: every file matches the manifest');
    return f.length ? 1 : 0;
  }
  const vcf = val('--vcf-app');
  if (!vcf) { console.error('usage: import-vcf-forms.js --vcf-app <checkout> [--check] | --verify'); return 2; }
  const { files, manifest } = build(path.resolve(vcf), gitHead(path.resolve(vcf), has('--allow-dirty')));
  if (has('--check')) {
    const bad = [];
    for (const [p, b] of files) { const cur = fs.existsSync(path.join(ROOT, p)) ? fs.readFileSync(path.join(ROOT, p)) : null; if (!cur || !cur.equals(b)) bad.push(p); }
    for (const n of names(ROOT)) if (n !== `${OUT}/manifest.json` && !files.has(n)) bad.push(n);
    const mp = path.join(ROOT, OUT, 'manifest.json');
    if (!fs.existsSync(mp) || fs.readFileSync(mp, 'utf8') !== text(manifest)) bad.push(`${OUT}/manifest.json`);
    if (bad.length) { console.error('VCF-STALE these differ from the checkout:\n  ' + bad.join('\n  ')); return 1; }
    console.log('fhir/vcf is current'); return 0;
  }
  fs.rmSync(path.join(ROOT, OUT), { recursive: true, force: true });
  for (const [p, b] of files) { fs.mkdirSync(path.dirname(path.join(ROOT, p)), { recursive: true }); fs.writeFileSync(path.join(ROOT, p), b); }
  fs.mkdirSync(path.join(ROOT, OUT), { recursive: true });
  fs.writeFileSync(path.join(ROOT, OUT, 'manifest.json'), text(manifest));
  console.log(`wrote ${files.size} file(s) and ${OUT}/manifest.json (VCF ${manifest.source.commit.slice(0, 7)})`);
  return 0;
}
module.exports = { build, verify, listReleased, names, FORMAT, OUT };
if (require.main === module) { try { process.exit(main(process.argv.slice(2))); } catch (e) { console.error('VCF-IMPORT ' + e.message); process.exit(1); } }
