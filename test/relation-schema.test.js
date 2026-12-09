'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { validateRelationSet } = require('../scripts/relation-schema');

const example = () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'examples', 'synthetic-fever-relations.json'), 'utf8'));

test('the synthetic example is a valid relation set', () => {
  assert.deepStrictEqual(validateRelationSet(example()), { ok: true, errors: [] });
});

test('a reviewed relation in a reviewed set, with reviewer and evidence, is valid', () => {
  const s = example();
  s.status = 'reviewed'; s.governance.reviewer = 'Synthetic Reviewer';
  Object.assign(s.relations[0], { reviewStatus: 'reviewed', reviewer: 'Synthetic Reviewer', evidence: 'Synthetic source note.' });
  assert.deepStrictEqual(validateRelationSet(s).errors, []);
});

test('each broken set is refused with the path of the fault', () => {
  const cases = [
    ['set.format', s => { s.format = 'x'; }],
    ['set.id', s => { s.id = 'Fever Relations'; }],
    ['set.relations', s => { s.relations = []; }],
    ['set.extra', s => { s.extra = 1; }],
    ['set.relations[0].relationType', s => { s.relations[0].relationType = 'causes'; }],
    ['set.relations[0].relationType', s => { s.relations[0].relationType = 'coOccursWith'; }],
    ['set.relations[0].source', s => { s.relations[0].source = 'derived'; }],
    ['set.relations[0].to.kind', s => { s.relations[0].to.kind = 'pathway'; }],
    ['set.relations[0].from.kind', s => { s.relations[0].from.kind = 'form'; }],
    ['set.relations[0].to', s => { s.relations[0].to = { ...s.relations[0].from }; }],
    ['set.relations[0].rationale', s => { delete s.relations[0].rationale; }],
    ['set.relations[0].version', s => { s.relations[0].version = '1'; }],
    ['set.relations[0].to.version', s => { s.relations[0].to.version = 'latest'; }],
    ['set.relations[1].id', s => { s.relations[1].id = s.relations[0].id; }],
    ['set.relations[0].reviewer', s => { s.relations[0].reviewer = 'Someone'; }],
    ['set.relations[0].reviewStatus', s => { s.relations[0].reviewStatus = 'reviewed'; s.relations[0].reviewer = 'R'; s.relations[0].evidence = 'E'; }],
    ['set.governance.reviewer', s => { s.governance.reviewer = 'Someone'; }],
    ['set.relations[0].evidence', s => { s.status = 'reviewed'; s.governance.reviewer = 'R'; s.relations[0].reviewStatus = 'reviewed'; s.relations[0].reviewer = 'R'; }],
  ];
  for (const [where, mutate] of cases) {
    const s = example(); mutate(s);
    const r = validateRelationSet(s);
    assert.strictEqual(r.ok, false, where);
    assert.ok(r.errors.some(e => e.startsWith(where)), `${where} in ${JSON.stringify(r.errors)}`);
  }
});

test('the CLI tells the valid example from an invalid one', () => {
  const { spawnSync } = require('child_process');
  const script = path.join(__dirname, '..', 'scripts', 'relation-schema.js');
  const ok = path.join(__dirname, '..', 'docs', 'examples', 'synthetic-fever-relations.json');
  assert.strictEqual(spawnSync('node', [script, ok]).status, 0);
  const tmp = path.join(require('os').tmpdir(), `rel-bad-${process.pid}.json`);
  const s = example(); s.relations[0].relationType = 'causes';
  fs.writeFileSync(tmp, JSON.stringify(s));
  try { assert.strictEqual(spawnSync('node', [script, tmp]).status, 1); } finally { fs.unlinkSync(tmp); }
});
