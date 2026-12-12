'use strict';
// S7.07b/c: fhir/vcf/ holds only released VCF forms, byte for byte; the verifier names planted faults. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const V = require('../scripts/import-vcf-forms');

const form = (id, status = 'released') => JSON.stringify({ format: 'vcf/form/1', id, version: 1, status, reviewedBy: 'tester' }, null, 2) + '\n';
function fakeVcf(forms) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'vcf-')), g = a => execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { stdio: 'pipe' });
  for (const [id, st] of forms) { fs.mkdirSync(path.join(d, 'released/forms', id), { recursive: true }); fs.writeFileSync(path.join(d, 'released/forms', id, '1.json'), form(id, st)); }
  fs.mkdirSync(path.join(d, 'forms/drafts'), { recursive: true }); fs.writeFileSync(path.join(d, 'forms/drafts/secret.json'), '{"draft":true}');
  g(['init', '-q']); g(['add', '-A']); g(['commit', '-qm', 'x']);
  return d;
}
const mem = (m, files) => ({ manifest: m, read: p => files.get(p) || null, names: [...files.keys()] });

test('build copies only released forms byte for byte and records sha256 and commit', () => {
  const d = fakeVcf([['a', 'released'], ['b', 'released']]);
  const { files, manifest } = V.build(d, 'c0ffee');
  assert.deepStrictEqual([...files.keys()].sort(), ['fhir/vcf/forms/a/1.json', 'fhir/vcf/forms/b/1.json']);
  assert.ok(![...files.keys()].some(k => /draft|secret/.test(k)));
  assert.strictEqual(files.get('fhir/vcf/forms/a/1.json').toString(), form('a'));
  assert.strictEqual(manifest.files[0].source.commit, 'c0ffee'); assert.match(manifest.files[0].sha256, /^[0-9a-f]{64}$/);
});

test('a released file that is not status released is refused', () => {
  assert.throws(() => V.build(fakeVcf([['a', 'draft']]), 'c'), /only released forms/);
});

test('verify: clean, then planted faults (missing, changed, unlisted, bad manifest)', () => {
  const { files, manifest } = V.build(fakeVcf([['a', 'released']]), 'c');
  const ok = mem(manifest, new Map(files));
  assert.deepStrictEqual(V.verify(ok.manifest, ok.read, [...ok.names, 'fhir/vcf/manifest.json']), []);
  const miss = new Map(files); miss.delete('fhir/vcf/forms/a/1.json');
  assert.deepStrictEqual(V.verify(manifest, p => miss.get(p) || null, [...miss.keys()]).map(f => f.code), ['VCF-FILE-MISSING']);
  const ch = new Map(files); ch.set('fhir/vcf/forms/a/1.json', Buffer.from('{"edited":1}'));
  assert.deepStrictEqual(V.verify(manifest, p => ch.get(p) || null, [...ch.keys()]).map(f => f.code), ['VCF-FILE-CHANGED']);
  const extra = new Map(files); extra.set('fhir/vcf/forms/z/1.json', Buffer.from('{}'));
  assert.deepStrictEqual(V.verify(manifest, p => extra.get(p) || null, [...extra.keys()]).map(f => f.code), ['VCF-FILE-UNLISTED']);
  assert.strictEqual(V.verify({}, () => null, [])[0].code, 'VCF-MANIFEST');
});

test('the committed fhir/vcf/ matches its manifest', () => {
  const r = require('child_process').spawnSync('node', [path.join(__dirname, '../scripts/import-vcf-forms.js'), '--verify'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
});
