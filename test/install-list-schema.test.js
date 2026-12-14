'use strict';
// S7.12a: install list shape. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { validateInstallList, FORMAT } = require('../scripts/install-list-schema');

test('a minimal list and an empty list are valid', () => {
  assert.strictEqual(validateInstallList({ format: FORMAT, entries: [] }).ok, true);
});
test('the built-in selftest passes', () => {
  const out = execFileSync('node', [path.join(__dirname, '..', 'scripts', 'install-list-schema.js'), '--selftest'], { encoding: 'utf8' });
  assert.match(out, /selftest: ok/);
});
test('an unknown app and a bad checksum are refused', () => {
  const e = { id: 'a', kind: 'form', version: '1', status: 'draft', checksum: 'sha256:00', path: 'fhir/a.json', fits: ['vcf', 'x'], dataNeeds: [] };
  const r = validateInstallList({ format: FORMAT, entries: [e] });
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors.some(m => /checksum/.test(m)) && r.errors.some(m => /fits/.test(m)));
});

// S12.08a: kind pack
test('a pack entry must fit vcf, and only vcf', () => {
  const entry = { id: 'ckd', kind: 'pack', version: '0.1.0', status: 'draft', title: 'Chronic kidney disease', checksum: `sha256:${'a'.repeat(64)}`, path: 'packs/ckd/pack.json', fits: ['vcf'], dataNeeds: [] };
  const ok = () => ({ format: FORMAT, entries: [{ ...entry }] });
  assert.deepStrictEqual(validateInstallList(ok()), { ok: true, errors: [] });
  const x = ok(); x.entries[0].fits = ['case'];
  assert.match(validateInstallList(x).errors.join('\n'), /must fit vcf/);
  const y = ok(); y.entries[0].fits = ['vcf', 'case'];
  assert.deepStrictEqual(validateInstallList(y), { ok: true, errors: [] });
});

// S28.01 (W99): compatibility metadata on a list entry
test('an install-list entry may name its runtime and apps; an undefined capability or app is refused', () => {
  const entry = (extra) => ({ format: FORMAT, entries: [{ id: 'a', kind: 'form', version: '1', status: 'draft', checksum: `sha256:${'a'.repeat(64)}`, path: 'fhir/a.json', fits: ['vcf'], dataNeeds: [], ...extra }] });
  assert.deepStrictEqual(validateInstallList(entry({ runtime: { requires: ['rule-eval'] }, compatibleApps: [{ app: 'emr' }] })), { ok: true, errors: [] });
  assert.match(validateInstallList(entry({ runtime: { requires: ['teleport'] } })).errors.join('\n'), /"teleport" is not defined/);
  assert.match(validateInstallList(entry({ compatibleApps: [{ app: 'toaster' }] })).errors.join('\n'), /app: must be one of/);
});
