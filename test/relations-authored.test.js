'use strict';
// S7.04c (encyclopedia 3.2): initial draft relations for diabetes, hypertension and metabolic risk, and the elements they name.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { validateElement } = require('../scripts/element-schema');
const { validateRelationSet } = require('../scripts/relation-schema');

const root = path.join(__dirname, '..', 'encyclopedia');
const els = fs.readdirSync(path.join(root, 'encyclopedia-element')).map(id => JSON.parse(fs.readFileSync(path.join(root, 'encyclopedia-element', id, '0.1.0.json'), 'utf8')));
const sets = fs.readdirSync(path.join(root, 'relation-set')).map(id => JSON.parse(fs.readFileSync(path.join(root, 'relation-set', id, '0.1.0.json'), 'utf8')));
const four = ['core.fever', 'core.body-temperature', 'dm.type-2-diabetes', 'dm.hba1c'];

test('the four elements S6.16 points at, and the metabolic ones, exist and validate', () => {
  for (const id of [...four, 'htn.hypertension', 'core.blood-pressure', 'core.body-mass-index']) {
    const el = els.find(e => e.id === id);
    assert.ok(el, id);
    assert.deepStrictEqual(validateElement(el), { ok: true, errors: [] }, id);
  }
});

test('nothing authored here is reviewed and no code is called verified', () => {
  for (const el of els) { assert.strictEqual(el.status, 'draft'); assert.ok(!('reviewer' in el.governance)); }
  const set = sets.find(s => s.id === 'core.metabolic-risk-relations');
  assert.deepStrictEqual(validateRelationSet(set), { ok: true, errors: [] });
  assert.strictEqual(set.status, 'draft');
  assert.ok(!('reviewer' in set.governance));
  for (const r of set.relations) { assert.strictEqual(r.reviewStatus, 'draft'); assert.match(r.rationale, /not reviewed/); }
  for (const id of four) assert.ok(els.find(e => e.id === id).anchor.codes.every(c => c.version === 'demo-1'));
});

test('check-relations --strict has no warning and no error', () => {
  const r = spawnSync('node', [path.join(__dirname, '..', 'scripts', 'check-relations.js'), '--strict'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stdout);
  assert.match(r.stdout, /0 error\(s\), 0 warning\(s\)/);
});
