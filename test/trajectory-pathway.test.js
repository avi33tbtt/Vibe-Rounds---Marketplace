'use strict';
// S7.11b: a trajectory definition is a pathway end and an installable VCF pathway. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert');
const { checkRelations, load } = require('../scripts/check-relations');
const list = require('../install-list.json');

test('the fever pathway is listed for VCF with its data needs', () => {
  const e = list.entries.find(x => x.kind === 'pathway' && x.id === 'core.fever-trajectory');
  assert.deepStrictEqual(e.fits, ['vcf']);
  assert.strictEqual(e.status, 'draft');
  assert.deepStrictEqual(e.dataNeeds, ['element:core.body-temperature', 'element:core.fever', 'form:core.vitals-form']);
});

test('a relation may end at the trajectory; a wrong id or version does not resolve', () => {
  const real = load();
  const run = to => checkRelations({ ...real, sets: [{ file: 'x', set: { ...real.sets[0].set, status: 'draft',
    relations: [{ ...real.sets[0].set.relations[0], relationType: 'signals', from: { kind: 'element', id: 'core.fever' }, to }] } }] });
  const ok = run({ kind: 'pathway', id: 'core.fever-trajectory', version: '0.1.0' });
  assert.deepStrictEqual([ok.errors, ok.warnings], [[], []]);
  assert.strictEqual(run({ kind: 'pathway', id: 'core.fever-trajectory', version: '9.9.9' }).warnings.length, 1);
  assert.strictEqual(run({ kind: 'pathway', id: 'core.no-such' }).warnings.length, 1);
});
