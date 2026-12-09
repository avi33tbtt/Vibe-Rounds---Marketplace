'use strict';
// S6.16: VCF's two relationships are in the encyclopedia as draft relations, with their source, and none became reviewed.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { validateRelationSet } = require('../scripts/relation-schema');

const root = path.join(__dirname, '..', 'encyclopedia', 'relation-set');
const sets = { 'core.fever-relations': 'fever-temperature', 'dm.hba1c-relations': 'dm2-hba1c' };
const sums = { 'fever-temperature': '19a54717bfa38d15baf17555c4b7443e1723f62cfb9a2ce81b7f56b5522177c3', 'dm2-hba1c': '3ab9f16c130890c640d8532921df0dbca33169eba87b3d1c8745d8a4df356a02' };
const load = id => JSON.parse(fs.readFileSync(path.join(root, id, '0.1.0.json'), 'utf8'));

test('each VCF relationship is there, valid, with its source named', () => {
  for (const [id, vcfId] of Object.entries(sets)) {
    const s = load(id);
    assert.deepStrictEqual(validateRelationSet(s), { ok: true, errors: [] }, id);
    assert.ok(s.governance.provenance.includes(`id ${vcfId}`));
    assert.ok(s.governance.provenance.includes(`sha256:${sums[vcfId]}`));
    assert.ok(s.relations.some(r => r.relationType === 'signals'));
    assert.ok(s.relations.some(r => r.relationType === 'measuredBy' && r.to.kind === 'form'));
  }
});

test('none became reviewed', () => {
  for (const id of Object.keys(sets)) {
    const s = load(id);
    assert.strictEqual(s.status, 'draft');
    assert.ok(!('reviewer' in s.governance));
    for (const r of s.relations) {
      assert.strictEqual(r.reviewStatus, 'draft');
      assert.ok(!('reviewer' in r));
      assert.match(r.rationale, /not reviewed/);
    }
  }
});
