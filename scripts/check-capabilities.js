// Checks the shape of every `capability` file listed in fhir/manifest.json. Checksums are checked by check.js.
// Publishing a manifest grants nothing: an app that does not know the role ignores it.
const fs = require('fs'), path = require('path');

const FIELDS = ['format', 'capability_id', 'name', 'category', 'source', 'version', 'integration', 'binding', 'inputs',
  'outputs', 'requires', 'dependencies', 'integrity', 'permissions', 'execution_mode'];

function problems(m, file) {
  const out = FIELDS.filter((k) => m[k] === undefined).map((k) => `missing ${k}`);
  if (out.length) return out;
  if (m.format !== 'vrr-capability/1') out.push('format must be vrr-capability/1');
  if (file !== `fhir/capabilities/${m.capability_id}.json`) out.push('file name must be the capability_id');
  if (!/^\d+\.\d+\.\d+$/.test(m.version)) out.push('version must be x.y.z');
  if (!['service', 'package'].includes(m.integration)) out.push('integration must be service or package');
  if (!/^[0-9a-f]{40}$/.test(m.source.commit)) out.push('source.commit must be a full commit id');
  if (!/^[0-9a-f]{64}$/.test(m.integrity.sha256)) out.push('integrity.sha256 must be 64 hex characters');
  if (m.execution_mode !== 'deterministic') out.push('execution_mode must be deterministic');
  return out;
}

function check(root) {
  const { files } = JSON.parse(fs.readFileSync(path.join(root, 'fhir/manifest.json')));
  const listed = files.filter((f) => f.role === 'capability');
  const found = listed.flatMap((f) => {
    let m;
    try { m = JSON.parse(fs.readFileSync(path.join(root, f.path))); } catch { return [`${f.path}: not readable JSON`]; }
    return problems(m, f.path).map((p) => `${f.path}: ${p}`);
  });
  return { count: listed.length, problems: found };
}

module.exports = { check, problems };

if (require.main === module) {
  const r = check(path.join(__dirname, '..'));
  if (r.problems.length) { console.error(r.problems.join('\n')); process.exit(1); }
  console.log(`${r.count} capability manifests OK`);
}
