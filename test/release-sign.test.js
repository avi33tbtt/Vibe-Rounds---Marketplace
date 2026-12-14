// Row S25.05a. Throwaway keys only; the real private key is never here. Synthetic data only. Not for clinical use.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, appendFileSync, mkdtempSync, cpSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { signRelease, checkRelease, LISTS } from '../scripts/release-sign.js';
import { checkReleaseSignature } from '../scripts/check-market.js';

const REPO = fileURLToPath(new URL('../', import.meta.url));
const dirs = [];
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

function setup({ status = 'active' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'reltest-')); dirs.push(root);
  for (const p of ['artefacts', 'encyclopedia', 'fhir', 'packs', 'shared', 'slices', ...LISTS]) cpSync(join(REPO, p), join(root, p), { recursive: true });
  const k = generateKeyPairSync('ed25519');
  writeFileSync(join(root, 'trusted-keys.json'), JSON.stringify({ keys: [{ keyId: 'test', status, publicKeyPem: k.publicKey.export({ type: 'spki', format: 'pem' }) }] }));
  signRelease({ root, keyId: 'test', privateKeyPem: k.privateKey.export({ type: 'pkcs8', format: 'pem' }) });
  return root;
}
const ids = (root) => [...new Set(checkRelease({ root }).map((f) => f.id))];
const firstPath = (root, list) => JSON.parse(readFileSync(join(root, list), 'utf8')).entries[0].path;

test('a signed, untouched copy of the live content passes', () => { assert.deepEqual(checkRelease({ root: setup() }), []); });

test('unsigned is flagged', () => {
  for (const f of ['release.json', 'release.sig.json']) { const r = setup(); rmSync(join(r, f)); assert.deepEqual(ids(r), ['REL-UNSIGNED']); }
});

test('a changed list is flagged, each of the five', () => {
  for (const list of LISTS) { const r = setup(); appendFileSync(join(r, list), ' '); assert.deepEqual(checkRelease({ root: r }), [{ id: 'REL-LIST-TAMPERED', path: list }]); }
});

test('a changed or missing content file is flagged', () => {
  for (const list of ['index.json', 'install-list.json', 'encyclopedia/index.json']) {
    const r = setup(); const p = firstPath(r, list); appendFileSync(join(r, p), ' ');
    assert.ok(checkRelease({ root: r }).some((f) => f.id === 'REL-FILE-TAMPERED' && f.path === p), list);
    rmSync(join(r, p)); assert.deepEqual(ids(r), ['REL-FILE-TAMPERED']);
  }
});

test('a changed release.json, a revoked key and a broken signature file are refused', () => {
  const a = setup(); appendFileSync(join(a, 'release.json'), ' '); assert.deepEqual(ids(a), ['REL-SIG-INVALID']);
  assert.deepEqual(ids(setup({ status: 'revoked' })), ['REL-KEY-NOT-TRUSTED']);
  const b = setup(); writeFileSync(join(b, 'release.sig.json'), 'not json'); assert.deepEqual(ids(b), ['REL-SIG-INVALID']);
});

test('market check: require fails without a good release signature; check looks only when one is there; off never looks', () => {
  const good = setup();
  assert.deepEqual(checkReleaseSignature({ root: good, mode: 'require' }), []);
  appendFileSync(join(good, 'index.json'), ' ');
  for (const mode of ['check', 'require']) assert.deepEqual(checkReleaseSignature({ root: good, mode }), [{ id: 'C2-REL-LIST-TAMPERED', path: 'index.json' }]);
  assert.deepEqual(checkReleaseSignature({ root: good, mode: 'off' }), []);
  rmSync(join(good, 'release.json')); rmSync(join(good, 'release.sig.json'));
  assert.deepEqual(checkReleaseSignature({ root: good, mode: 'check' }), []);
  assert.deepEqual(checkReleaseSignature({ root: good, mode: 'require' }), [{ id: 'C2-REL-UNSIGNED', path: 'release.json' }]);
});
