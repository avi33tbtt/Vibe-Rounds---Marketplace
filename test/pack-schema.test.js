'use strict';
// S13.06.1: the disease pack manifest schema. PROTOTYPE. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const path = require('path');
const { validatePack, sample, FORMAT } = require('../scripts/pack-schema');

test('the selftest of the pack schema passes', () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'pack-schema.js'), '--selftest'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stdout);
  assert.ok(!/FAIL/.test(r.stdout));
});

test('a pack with no generator carrier says what is missing', () => {
  const x = sample(); x.parts.cohortModules = []; x.parts.caseProfiles = [];
  const r = validatePack(x);
  assert.strictEqual(r.ok, false);
  assert.match(r.errors.join('\n'), /needs a synthetic data generator.*cohortModules or caseProfiles/);
});

test('the sample is the documented format and passes', () => {
  assert.strictEqual(sample().format, FORMAT);
  assert.deepStrictEqual(validatePack(sample()), { ok: true, errors: [] });
});

test('a non-object manifest is refused, not thrown on', () => {
  for (const v of [null, [], 'x', 3]) assert.strictEqual(validatePack(v).ok, false);
});
