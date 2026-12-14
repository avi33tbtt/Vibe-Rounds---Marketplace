// Row S25.05a: release.json over the list files, its Ed25519 signature, and the check of both. Prototype. Synthetic data only. Not for clinical use.
//   node scripts/release-sign.js sign --key <private.pem> --key-id <id>    writes release.json and release.sig.json
//   node scripts/release-sign.js check                                     exit 1 on unsigned or tampered
// The chain: signature, then release.json, then the five lists, then every file a list names, by its checksum.
// A signature proves who published the bytes, not that the content is safe or reviewed. Findings carry a rule id and a path only.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const LISTS = ['index.json', 'install-list.json', 'encyclopedia/index.json', 'fhir/manifest.json', 'refresh.json'];
const PUBLISHER = 'vibe-rounds';

const sha = (b) => createHash('sha256').update(b).digest('hex');
const read = (root, p) => { try { return readFileSync(join(root, p)); } catch { return undefined; } };
const json = (b) => { try { return JSON.parse(b); } catch { return undefined; } };

export function buildRelease(root = ROOT) {
  const files = LISTS.map((path) => {
    const b = read(root, path);
    if (b === undefined) throw new Error(`list file missing: ${path}`);
    return { path, sha256: sha(b) };
  });
  return JSON.stringify({ format: 'vibe-market-release/1', publisher: PUBLISHER, files }, null, 2) + '\n';
}

export function signRelease({ root = ROOT, privateKeyPem, keyId }) {
  const text = buildRelease(root);
  const signature = sign(null, Buffer.from(text), createPrivateKey(privateKeyPem)).toString('base64');
  writeFileSync(join(root, 'release.json'), text);
  writeFileSync(join(root, 'release.sig.json'), JSON.stringify({ algorithm: 'ed25519', keyId, signature }, null, 2) + '\n');
}

// Every { path, checksum | sha256 } a list names.
function listed(node, out = []) {
  if (Array.isArray(node)) for (const n of node) listed(n, out);
  else if (node && typeof node === 'object') {
    const sum = node.checksum ?? node.sha256;
    if (typeof node.path === 'string' && typeof sum === 'string') out.push({ path: node.path, sum: sum.replace(/^sha256:/, '') });
    for (const v of Object.values(node)) listed(v, out);
  }
  return out;
}

export function checkRelease({ root = ROOT } = {}) {
  const releaseBytes = read(root, 'release.json');
  const sigBytes = read(root, 'release.sig.json');
  if (releaseBytes === undefined || sigBytes === undefined) return [{ id: 'REL-UNSIGNED', path: releaseBytes === undefined ? 'release.json' : 'release.sig.json' }];
  const sig = json(sigBytes);
  if (sig?.algorithm !== 'ed25519' || typeof sig.keyId !== 'string' || typeof sig.signature !== 'string') return [{ id: 'REL-SIG-INVALID', path: 'release.sig.json' }];
  const keys = json(read(root, 'trusted-keys.json'))?.keys;
  const key = Array.isArray(keys) ? keys.find((k) => k?.keyId === sig.keyId) : undefined;
  if (key?.status !== 'active') return [{ id: 'REL-KEY-NOT-TRUSTED', path: 'trusted-keys.json' }];
  let good = false;
  try { good = verify(null, releaseBytes, createPublicKey(key.publicKeyPem), Buffer.from(sig.signature, 'base64')); } catch { /* bad key text */ }
  if (!good) return [{ id: 'REL-SIG-INVALID', path: 'release.sig.json' }];

  const release = json(releaseBytes);
  if (release?.format !== 'vibe-market-release/1' || !Array.isArray(release.files)) return [{ id: 'REL-INVALID', path: 'release.json' }];
  const findings = [];
  for (const list of LISTS) {
    const entry = release.files.find((f) => f?.path === list);
    const bytes = read(root, list);
    if (!entry || bytes === undefined || sha(bytes) !== entry.sha256) { findings.push({ id: 'REL-LIST-TAMPERED', path: list }); continue; }
    if (list === 'refresh.json') continue;   // its entries are history (from, to), not current files
    for (const { path, sum } of listed(json(bytes))) {
      const inside = resolve(root, path).startsWith(resolve(root) + sep);
      const file = inside ? read(root, path) : undefined;
      if (file === undefined || sha(file) !== sum) findings.push({ id: 'REL-FILE-TAMPERED', path });
    }
  }
  return findings;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [cmd] = process.argv.slice(2);
  const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
  if (cmd === 'sign' && arg('--key') && arg('--key-id')) {
    signRelease({ privateKeyPem: readFileSync(arg('--key'), 'utf8'), keyId: arg('--key-id') });
    console.log('release.json and release.sig.json written');
  } else if (cmd === 'check') {
    const findings = checkRelease();
    for (const f of findings) console.error(`${f.id} ${f.path}`);
    console.log(findings.length === 0 ? 'release check passed' : `release check failed: ${findings.length} finding(s)`);
    process.exit(findings.length === 0 ? 0 : 1);
  } else { console.error('usage: release-sign.js sign --key <pem> --key-id <id> | check'); process.exit(2); }
}
