'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const script = path.join(root, 'scripts', 'build-encyclopedia-index.js');
const file = path.join(root, 'encyclopedia', 'encyclopedia-element', 'core.vitals', '0.1.0.json');
const run = () => spawnSync('node', [script, '--check'], { encoding: 'utf8' });

test('the committed index is current and lists the 32 elements, 6 relation sets 4 terminology records 2 forms 2 trajectories 1 decision-support package 1 CQL library and 1 analytics spec', () => {
  assert.strictEqual(run().status, 0);
  const idx = JSON.parse(fs.readFileSync(path.join(root, 'encyclopedia', 'index.json'), 'utf8'));
  assert.strictEqual(idx.format, 'vibe-encyclopedia/1');
  assert.strictEqual(idx.entries.length, 49);
  assert.ok(idx.entries.every(e => /^sha256:[0-9a-f]{64}$/.test(e.checksum) && e.status === 'draft'));
});

test('a changed file fails the check, and an invalid file is refused', () => {
  const orig = fs.readFileSync(file);
  try {
    fs.writeFileSync(file, orig.toString('utf8').replace('Vital signs', 'Vital signs ') .replace('"name": "', '"name": "X'));
    const r = run();
    assert.strictEqual(r.status, 1);
    assert.match(r.stderr, /ENC-STALE/);
    fs.writeFileSync(file, orig.toString('utf8').replace('"composite"', '"vital"'));
    const r2 = run();
    assert.strictEqual(r2.status, 1);
    assert.match(r2.stderr, /ENC-INVALID .*element\.kind/);
  } finally { fs.writeFileSync(file, orig); }
  assert.strictEqual(run().status, 0);
});
