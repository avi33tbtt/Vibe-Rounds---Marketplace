'use strict';
// S5.12a: the diabetes pathway relation set is clean, its pathway end is a real index.json pathway, and a planted fault is caught.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { checkRelations } = require('../scripts/check-relations');

const root = path.join(__dirname, '..');
const read = f => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const set = () => read('encyclopedia/relation-set/dm.pathway-relations/0.1.0.json');
const elements = fs.readdirSync(path.join(root, 'encyclopedia', 'encyclopedia-element')).map(id => ({ id, version: '0.1.0' }));
const market = read('index.json').entries ? read('index.json').entries : Object.values(read('index.json'));
const run = s => checkRelations({ sets: [{ file: 'a.json', set: s }], elements, market });

test('the set is a draft with no errors or warnings', () => {
  const s = set();
  assert.strictEqual(s.status, 'draft');
  assert.ok(s.relations.every(r => r.relationType === 'signals' && r.to.kind === 'pathway' && r.reviewStatus === 'draft'));
  const r = run(s);
  assert.deepStrictEqual([r.errors, r.warnings], [[], []]);
});

test('planted faults: a pathway that does not exist, and a pathway as the start, are reported', () => {
  const s = set(); s.relations[0].to.id = 'no-such-pathway';
  assert.ok(run(s).warnings.length + run(s).errors.length > 0);
  const t = set(); t.relations[0].from = { kind: 'pathway', id: 'dm' };
  assert.ok(run(t).errors.length > 0 || run(t).warnings.length > 0);
});
