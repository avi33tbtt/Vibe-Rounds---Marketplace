'use strict';
// Chunk 0.2: the "In force" rules in docs/CONVENTIONS.md are true of every entry in index.json. Pure, no CCIS checkout needed.
// Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const entries = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8')).entries;
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'scripts', 'catalog-config.json'), 'utf8'));
const doc = fs.readFileSync(path.join(root, 'docs', 'CONVENTIONS.md'), 'utf8');

const ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
const SEMVER = /^\d+\.\d+\.\d+$/;

test('the conventions file states the id pattern it checks', () => {
  assert.ok(doc.includes('^[a-z][a-z0-9-]*(\\.[a-z][a-z0-9-]*)*$'));
  assert.ok(doc.includes('**In force**') && doc.includes('**Proposed**'));
});

test('every id matches the pattern, and every family is listed in the catalog config', () => {
  for (const e of entries) {
    assert.match(e.id, ID, e.id);
    const family = e.id.split('.')[0];
    assert.ok(cfg.topicsByPrefix[family], 'family not in catalog-config.json: ' + family);
  }
});

test('versions are MAJOR.MINOR.PATCH, paths follow the layout, files exist', () => {
  for (const e of entries) {
    assert.match(e.version, SEMVER, e.id);
    assert.strictEqual(e.path, `artefacts/${e.id}/${e.version}.json`);
    assert.ok(fs.existsSync(path.join(root, e.path)), e.path);
  }
  const keys = entries.map(e => e.id + '@' + e.version);
  assert.strictEqual(new Set(keys).size, keys.length, 'one entry per id and version');
});

test('dependencies name exact versions of entries that exist', () => {
  const have = new Set(entries.map(e => e.id + '@' + e.version));
  for (const e of entries) for (const r of e.references) {
    assert.match(r.version, SEMVER, e.id + ' -> ' + r.id);
    assert.ok(have.has(r.id + '@' + r.version), e.id + ' references a missing ' + r.id + '@' + r.version);
  }
});

test('checksums are sha256: plus 64 lower-case hex, canonical form is ccis-canonical-json/1', () => {
  for (const e of entries) {
    assert.match(e.checksum, /^sha256:[0-9a-f]{64}$/, e.id);
    assert.strictEqual(e.canonicalForm, 'ccis-canonical-json/1', e.id);
  }
});

test('the pattern would refuse a bad id (planted)', () => {
  for (const bad of ['Dm.core', 'dm_core', 'dm.', '.dm', 'dm..core', '1dm', 'dm.core.SNOMED44054006'])
    assert.doesNotMatch(bad, ID, bad);
});
