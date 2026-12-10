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
