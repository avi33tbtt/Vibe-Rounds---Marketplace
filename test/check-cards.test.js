'use strict';
// M19.02 (F02): form card checker. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { checkCards, checkCard, published } = require('../scripts/check-cards');

const known = published(path.join(__dirname, '..'));
const good = () => ({ format: 'vibe-form-card/1', formId: 'hba1c', formVersion: 1, status: 'draft',
  contexts: [{ system: 'http://snomed.info/sct', code: '44054006', display: 'Type 2 diabetes mellitus', rule: 'Test rule only.' }],
  caseAnalytics: ['dm2-hba1c-control'], cohortAnalytics: ['dm2_control'] });
const errors = change => checkCard({ ...good(), ...change }, 'hba1c.json', known).join('\n');

test('a good card passes, and empty lists are valid', () => {
  assert.strictEqual(errors({}), '');
  assert.strictEqual(errors({ contexts: [], caseAnalytics: [], cohortAnalytics: [] }), '');
});

test('an unknown analytics id is refused, and a case id is not a cohort id', () => {
  assert.match(errors({ caseAnalytics: ['nope'] }), /caseAnalytics: nope is not in/);
  assert.match(errors({ cohortAnalytics: ['dm2-hba1c-control'] }), /cohortAnalytics: dm2-hba1c-control is not in/);
});

test('an unknown form or version is refused', () => {
  assert.match(checkCard({ ...good(), formId: 'nope' }, 'nope.json', known).join(), /unknown form nope@1/);
  assert.match(errors({ formVersion: 9 }), /unknown form hba1c@9/);
});

test('wrong file name, status, context shape and repeats are refused', () => {
  assert.match(checkCard(good(), 'other.json', known).join(), /file name/);
  assert.match(errors({ status: 'reviewed' }), /status must be draft/);
  assert.match(errors({ contexts: [{ code: '1' }] }), /contexts\[0\] needs exactly/);
  assert.match(errors({ caseAnalytics: ['care-gaps', 'care-gaps'] }), /repeats an id/);
});

test('the cards in this repo pass', () => {
  assert.deepStrictEqual(checkCards().errors, []);
});

test('F15: cards.json must list every card with its current checksum', () => {
  const fs = require('fs'), os = require('os');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-'));
  for (const p of ['cards', 'fhir/manifest.json', 'fhir/vcf/manifest.json', 'cards.json']) fs.cpSync(path.join(__dirname, '..', p), path.join(root, p), { recursive: true });
  assert.deepStrictEqual(checkCards(root).errors, []);
  fs.appendFileSync(path.join(root, 'cards', 'hba1c.json'), ' ');
  assert.match(checkCards(root).errors.join(), /cards\.json: not current/);
  fs.rmSync(path.join(root, 'cards.json'));
  assert.match(checkCards(root).errors.join(), /cards\.json: missing/);
});
