// Row G4c: the Marketplace verifies a signature. Synthetic data only. Not for clinical use.
// Throwaway keys only; the real private key is never here. Needs CCIS_DIR (a CCIS checkout with ccis-sign.js).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, cpSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { checkSignature, readFiles } from '../scripts/check-market.js';

const REPO = new URL('../', import.meta.url).pathname;
const CCIS = process.env.CCIS_DIR ? resolve(process.env.CCIS_DIR) : null;
const skip = CCIS ? false : 'set CCIS_DIR to a CCIS checkout to run this case';
const mod = (n) => import(pathToFileURL(join(CCIS, n)).href);
const dirs = [];
const AT = '2026-11-30T06:00:00Z';

function keys() {
  const k = generateKeyPairSync('ed25519');
  return { priv: k.privateKey.export({ type: 'pkcs8', format: 'pem' }), pub: k.publicKey.export({ type: 'spki', format: 'pem' }) };
}
// A temp copy of this market, signed with a throwaway key and trusted by a throwaway list.
async function setup({ status = 'active', trustKey = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'sigtest-')); dirs.push(root);
  cpSync(join(REPO, 'artefacts'), join(root, 'artefacts'), { recursive: true });
  cpSync(join(REPO, 'index.json'), join(root, 'index.json'));
  const { loadMarket } = await mod('ccis-market.js'); const { signIndex, keyIdOf } = await mod('ccis-sign.js');
  const { priv, pub } = keys();
  const m = loadMarket({ indexText: readFileSync(join(root, 'index.json'), 'utf8'), files: readFiles(root) });
  assert.ok(m.ok);
  const s = signIndex({ market: m.market, privateKeyPem: priv, signedAt: AT }); assert.ok(s.ok);
  writeFileSync(join(root, 'index.sig.json'), JSON.stringify(s.signature));
  const list = trustKey ? [{ keyId: keyIdOf(pub), publicKeyPem: pub, status }] : [];
  writeFileSync(join(root, 'trusted-keys.json'), JSON.stringify({ keys: list }));
  return { root, sig: s.signature, pub, priv };
}
// Remove one entry (and its file) so the index changes but the market stays valid: the old signature goes stale.
async function changeIndex(root) {
  const { loadMarket } = await mod('ccis-market.js');
  const idx = JSON.parse(readFileSync(join(root, 'index.json'), 'utf8'));
  for (let i = idx.entries.length - 1; i >= 0; i--) {
    const files = readFiles(root); delete files[idx.entries[i].path];
    const next = { ...idx, entries: idx.entries.filter((_, j) => j !== i) };
    if (loadMarket({ indexText: JSON.stringify(next, null, 2) + '\n', files }).ok) { writeFileSync(join(root, 'index.json'), JSON.stringify(next, null, 2) + '\n'); rmSync(join(root, idx.entries[i].path)); return; }
  }
  assert.fail('no entry could be removed from the market');
}
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const ids = (f) => f.map((x) => x.id);

test('1 off: no findings even when the signature is bad', { skip }, async () => {
  const { root } = await setup(); writeFileSync(join(root, 'index.sig.json'), '{"nonsense":true}');
  assert.deepEqual(await checkSignature({ ccis: CCIS, root, mode: 'off' }), []);
});

test('2 check, no signature file: no findings', { skip }, async () => {
  const { root } = await setup(); rmSync(join(root, 'index.sig.json'));
  assert.deepEqual(await checkSignature({ ccis: CCIS, root, mode: 'check' }), []);
});

test('3 check, good signature from a trusted key: no findings', { skip }, async () => {
  const { root } = await setup();
  assert.deepEqual(await checkSignature({ ccis: CCIS, root, mode: 'check' }), []);
  assert.deepEqual(await checkSignature({ ccis: CCIS, root, mode: 'require' }), []);
});

test('4 check, index changed after signing: C2-SIG-INVALID naming CCIS-S-007', { skip }, async () => {
  const { root } = await setup(); await changeIndex(root);
  assert.deepEqual(await checkSignature({ ccis: CCIS, root, mode: 'check' }), [{ id: 'C2-SIG-INVALID', path: 'index.sig.json CCIS-S-007' }]);
});

test('5 require, no signature file: C2-SIG-MISSING', { skip }, async () => {
  const { root } = await setup(); rmSync(join(root, 'index.sig.json'));
  assert.deepEqual(await checkSignature({ ccis: CCIS, root, mode: 'require' }), [{ id: 'C2-SIG-MISSING', path: 'index.sig.json' }]);
});

test('6 a key not in the list and a revoked key are each refused', { skip }, async () => {
  const unknown = await setup({ trustKey: false }); const revoked = await setup({ status: 'revoked' });
  assert.deepEqual(await checkSignature({ ccis: CCIS, root: unknown.root, mode: 'check' }), [{ id: 'C2-SIG-INVALID', path: 'index.sig.json CCIS-S-005' }]);
  assert.deepEqual(await checkSignature({ ccis: CCIS, root: revoked.root, mode: 'check' }), [{ id: 'C2-SIG-INVALID', path: 'index.sig.json CCIS-S-006' }]);
});

test('7 malformed trusted-keys.json or signature: a finding, no throw', { skip }, async () => {
  const a = await setup(); writeFileSync(join(a.root, 'trusted-keys.json'), '{"keys":"x"}');
  assert.deepEqual(ids(await checkSignature({ ccis: CCIS, root: a.root, mode: 'check' })), ['C2-SIG-TRUSTED-LIST']);
  const b = await setup(); writeFileSync(join(b.root, 'trusted-keys.json'), 'not json');
  assert.deepEqual(ids(await checkSignature({ ccis: CCIS, root: b.root, mode: 'check' })), ['C2-SIG-TRUSTED-LIST']);
  const c = await setup(); writeFileSync(join(c.root, 'index.sig.json'), 'not json');
  assert.deepEqual(await checkSignature({ ccis: CCIS, root: c.root, mode: 'require' }), [{ id: 'C2-SIG-INVALID', path: 'index.sig.json CCIS-S-004' }]);
});

test('8 committed trusted-keys.json holds the owner key; findings never carry key or signature text', { skip }, async () => {
  const { keyIdOf } = await mod('ccis-sign.js');
  const t = JSON.parse(readFileSync(join(REPO, 'trusted-keys.json'), 'utf8'));
  assert.equal(t.keys.length, 1);
  assert.equal(t.keys[0].keyId, 'ed25519:6d025bfb5b258b17'); assert.equal(t.keys[0].status, 'active');
  assert.equal(keyIdOf(t.keys[0].publicKeyPem), t.keys[0].keyId);
  const out = [];
  const a = await setup(); await changeIndex(a.root); out.push(...await checkSignature({ ccis: CCIS, root: a.root, mode: 'check' }));
  const b = await setup({ trustKey: false }); out.push(...await checkSignature({ ccis: CCIS, root: b.root, mode: 'check' }));
  assert.ok(out.length >= 2);
  const text = JSON.stringify(out);
  for (const s of [a.sig.signature, b.sig.signature, a.pub, b.pub, 'BEGIN']) assert.ok(!text.includes(s.trim ? s.trim() : s));
  assert.ok(!existsSync(join(REPO, 'index.sig.json')), 'this step signs nothing');
});
