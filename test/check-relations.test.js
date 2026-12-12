'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { checkRelations, load } = require('../scripts/check-relations');

const base = () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'examples', 'synthetic-fever-relations.json'), 'utf8'));
const els = [{ id: 'core.fever', version: '0.1.0' }, { id: 'core.body-temperature', version: '0.1.0' }];
const run = (set, elements = els, market = []) => checkRelations({ sets: [{ file: 'a.json', set }], elements, market });
const rel = (id, type, from, to) => ({ id, relationType: type, from, to, rationale: 'r', source: 'authored', reviewStatus: 'draft', version: '0.1.0' });
const el = id => ({ kind: 'element', id });

test('a set whose ends all exist is clean; a form end is only a note', () => {
  const r = run(base());
  assert.deepStrictEqual(r.errors, []);
  assert.deepStrictEqual(r.warnings, []);
  assert.strictEqual(r.notes.length, 1);   // the example's fhir-path end
  const s = base(); s.relations.push(rel('t-form', 'measuredBy', el('core.body-temperature'), { kind: 'form', id: 'body-temperature' }));
  assert.strictEqual(run(s).notes.length, 2);
});

test('a missing end is a warning in a draft set and an error in a reviewed one', () => {
  const s = base(); s.relations[0].from.id = 'core.nothing';
  assert.strictEqual(run(s).warnings.length, 1);
  assert.strictEqual(run(s).errors.length, 0);
  s.status = 'reviewed'; s.governance.reviewer = 'R';
  const r = run(s);
  assert.strictEqual(r.errors.length, 1);
  assert.match(r.errors[0], /core\.nothing.*does not exist/);
});

test('an exact version that does not exist is dangling', () => {
  const s = base(); s.relations[0].to.version = '9.9.9';
  assert.strictEqual(run(s).warnings.length, 1);
});

test('pathway ends are looked up in index.json entries', () => {
  const s = base();
  s.relations = [rel('p', 'involves', { kind: 'pathway', id: 'dm' }, { kind: 'pathway', id: 'ckd' })];
  assert.strictEqual(run(s, els, [{ id: 'dm', type: 'pathway' }, { id: 'ckd', type: 'pathway' }]).warnings.length, 0);
  assert.strictEqual(run(s).warnings.length, 2);
});

test('a cycle in requires is an error; a cycle in signals is allowed', () => {
  const s = base();
  s.relations = [rel('a', 'requires', el('core.fever'), el('core.body-temperature')), rel('b', 'requires', el('core.body-temperature'), el('core.fever'))];
  const r = run(s);
  assert.ok(r.errors.some(e => e.startsWith('cycle in requires')));
  s.relations.forEach(x => { x.relationType = 'signals'; });
  assert.deepStrictEqual(run(s).errors, []);
});

test('the same relation in two sets is an error; a set that fails its schema is an error', () => {
  const a = base(), b = base(); b.id = 'core.other-relations';
  const r = checkRelations({ sets: [{ file: 'a.json', set: a }, { file: 'b.json', set: b }], elements: els, market: [] });
  assert.ok(r.errors.some(e => /already written in a\.json/.test(e)));
  const bad = base(); bad.relations[0].relationType = 'causes';
  assert.ok(run(bad).errors.some(e => /relationType/.test(e)));
});

test('the real repo has no error, and --strict fails while elements are missing', () => {
  const r = checkRelations(load());
  assert.deepStrictEqual(r.errors, []);
  const script = path.join(__dirname, '..', 'scripts', 'check-relations.js');
  assert.strictEqual(spawnSync('node', [script]).status, 0);
  if (r.warnings.length) assert.strictEqual(spawnSync('node', [script, '--strict']).status, 1);
});

// S5.12c: an element may signal a Case analytic (signals -> analytics-spec)
test('signals to an analytics-spec: valid shape, found by id and exact version, dangling otherwise', () => {
  const { validateRelationSet } = require('../scripts/relation-schema');
  const s = base();
  s.relations = [rel('t-spec', 'signals', el('core.fever'), { kind: 'analytics-spec', id: 'dm.hba1c-recency' })];
  assert.deepStrictEqual(validateRelationSet(s).errors, []);
  const specs = [{ id: 'dm.hba1c-recency', version: '0.1.0' }];
  const go = set => checkRelations({ sets: [{ file: 'a.json', set }], elements: els, market: [], specs });
  assert.deepStrictEqual(go(s).warnings, []);
  s.relations[0].to.version = '0.1.0'; assert.deepStrictEqual(go(s).warnings, []);
  s.relations[0].to.version = '9.9.9'; assert.strictEqual(go(s).warnings.length, 1);
  s.relations[0].to = { kind: 'analytics-spec', id: 'dm.nothing' }; assert.strictEqual(go(s).warnings.length, 1);
  s.relations[0] = rel('t-bad', 'memberOf', el('core.fever'), { kind: 'analytics-spec', id: 'dm.hba1c-recency' });
  assert.ok(validateRelationSet(s).errors.some(e => /to\.kind/.test(e)));
});

// S5.12d1: an element may signal a Cohort disease module (signals -> module), looked up in install-list.json
test('signals to a module: valid shape, found by id and exact version, dangling otherwise; the real install list is read', () => {
  const { validateRelationSet } = require('../scripts/relation-schema');
  const s = base();
  s.relations = [rel('t-mod', 'signals', el('core.fever'), { kind: 'module', id: 'dm2' })];
  assert.deepStrictEqual(validateRelationSet(s).errors, []);
  const modules = [{ id: 'dm2', version: '0.1.0' }];
  const go = (set, mods = modules) => checkRelations({ sets: [{ file: 'a.json', set }], elements: els, market: [], modules: mods });
  assert.deepStrictEqual(go(s).warnings, []);
  s.relations[0].to.version = '0.1.0'; assert.deepStrictEqual(go(s).warnings, []);
  s.relations[0].to.version = '9.9.9'; assert.strictEqual(go(s).warnings.length, 1);
  s.relations[0].to = { kind: 'module', id: 'nothing' }; assert.strictEqual(go(s).warnings.length, 1);
  s.relations[0].to = { kind: 'module', id: 'dm2' }; s.status = 'reviewed';
  assert.strictEqual(go(s, []).errors.length, 1, 'a reviewed set must name a module that exists');
  s.status = 'draft';
  for (const bad of [rel('t-b1', 'memberOf', el('core.fever'), { kind: 'module', id: 'dm2' }), rel('t-b2', 'requires', el('core.fever'), { kind: 'module', id: 'dm2' }), rel('t-b3', 'signals', { kind: 'module', id: 'dm2' }, el('core.fever'))]) {
    const t = base(); t.relations = [bad];
    assert.ok(validateRelationSet(t).errors.length > 0, bad.id + ' refused');
  }
  const real = load().modules.map(m => m.id).sort();
  assert.deepStrictEqual(real, ['ckd', 'copd', 'dm2', 'dm2-htn', 'hf', 'htn'], 'the six Cohort disease modules of install-list.json');
});
