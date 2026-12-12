'use strict';
// Encyclopedia chunk 1.4: the 11 ecosystem field sets, written as draft composite elements.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { validateElement } = require('../scripts/element-schema');

const root = path.join(__dirname, '..');
const dir = path.join(root, 'encyclopedia', 'encyclopedia-element');
const allIds = fs.readdirSync(dir).sort();
const load = id => JSON.parse(fs.readFileSync(path.join(dir, id, '0.1.0.json'), 'utf8'));
// elements authored after the migration (S7.04c, S7.10a, ...) say so in their provenance; the migrated 11 do not
const added = allIds.filter(i => /^Authored by S(7|12)\./.test(load(i).governance.provenance));
const ids = allIds.filter(i => !added.includes(i));

test('the 11 migrated elements are all there and all validate', () => {
  assert.strictEqual(ids.length, 11);
  for (const id of ids) {
    const el = load(id);
    assert.strictEqual(el.id, id);
    assert.deepStrictEqual(validateElement(el), { ok: true, errors: [] }, id);
  }
});

test('each one comes from a contextual-element artefact and stays a draft with no verified code', () => {
  const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  const entries = Array.isArray(index) ? index : (index.entries || index.artefacts || []);
  for (const id of ids) {
    const el = load(id);
    const src = entries.find(e => e.id === id && e.type === 'contextual-element');
    assert.ok(src, `${id} has a contextual-element source`);
    assert.strictEqual(el.status, 'draft');
    assert.strictEqual(el.kind, 'composite');
    assert.deepStrictEqual(el.anchor.codes, []);
    assert.ok(!('reviewer' in el.governance));
  }
});

test('artefacts/ is unchanged: every file still matches its checksum in index.json', () => {
  const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  const entries = Array.isArray(index) ? index : (index.entries || index.artefacts || []);
  assert.ok(entries.length >= 28);
  for (const e of entries) {
    const sha = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, e.path))).digest('hex');
    assert.ok(String(e.checksum).endsWith(sha), `${e.path} changed`);
  }
});

test('a planted fault is caught', () => {
  const el = load(ids[0]); el.kind = 'vital';
  assert.strictEqual(validateElement(el).ok, false);
});
