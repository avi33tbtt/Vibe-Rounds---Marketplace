'use strict';
// Encyclopedia chunk 5.1: native package. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { buildNativePackage, verifyNativePackage, OUT } = require('../scripts/build-native-package');

const root = path.join(__dirname, '..');
const entries = () => JSON.parse(fs.readFileSync(path.join(root, 'encyclopedia', 'index.json'), 'utf8')).entries;
const read = p => fs.readFileSync(path.join(root, p));

test('the package holds every indexed artifact with its content unchanged, and is repeatable', () => {
  const a = buildNativePackage(entries(), read), b = buildNativePackage(entries(), read);
  assert.deepStrictEqual(a.problems, []);
  assert.strictEqual(a.text, b.text);
  const pkg = JSON.parse(a.text);
  assert.strictEqual(pkg.count, entries().length);
  for (const x of pkg.artifacts) assert.deepStrictEqual(x.content, JSON.parse(read(entries().find(e => e.id === x.id && e.version === x.version).path)));
  assert.deepStrictEqual(verifyNativePackage(pkg, entries()), []);
});

test('the committed package is current', () => {
  assert.strictEqual(fs.readFileSync(OUT, 'utf8'), buildNativePackage(entries(), read).text);
});

test('planted faults: a changed file, a missing artifact, an extra artifact, a wrong count', () => {
  const e = entries();
  assert.match(buildNativePackage(e, p => Buffer.from(read(p).toString() + ' ')).problems[0], /does not match the checksum/);
  const pkg = JSON.parse(buildNativePackage(e, read).text);
  const missing = { ...pkg, count: pkg.count - 1, artifacts: pkg.artifacts.slice(1) };
  assert.match(verifyNativePackage(missing, e).join(), /not in the package/);
  assert.match(verifyNativePackage(pkg, e.slice(1)).join(), /not in the index/);
  assert.match(verifyNativePackage({ ...pkg, count: 1 }, e).join(), /count/);
  const tampered = JSON.parse(JSON.stringify(pkg)); tampered.artifacts[0].content.version = '9.9.9';
  assert.match(verifyNativePackage(tampered, e).join(), /content does not match/);
});

test('--check passes on the real package', () => {
  const r = spawnSync(process.execPath, [path.join(root, 'scripts', 'build-native-package.js'), '--check'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
});
