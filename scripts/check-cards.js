#!/usr/bin/env node
'use strict';
// M19.02 (F02): form cards, cards/<formId>.json: one form, the contexts that suggest it, and its Case and Cohort analytics.
// PROTOTYPE. Synthetic data only. Not for clinical use.
//   { format: "vibe-form-card/1", formId, formVersion, status: "draft", contexts: [{ system, code, display, rule }], caseAnalytics: [id], cohortAnalytics: [id] }
// formId and formVersion must be a form in fhir/vcf/manifest.json; analytics ids must be in fhir/manifest.json. An empty list is valid.
// contexts and rule (plain words) are copied from VCF's relations; VCF stays the source. status is draft only (nothing here is reviewed).
// F15: cards.json lists every card with its sha256, so an app can check the bytes it reads (VCC, EMR). A matching sum proves the same bytes, not who wrote them.
//   checkCards(root) -> { cards, errors }        node scripts/check-cards.js [root]     exit 1 on an error
//   node scripts/check-cards.js --write [root]   writes cards.json from cards/ (only when every card passes)
const fs = require('fs');
const path = require('path');

const FORMAT = 'vibe-form-card/1';
const KEYS = ['format', 'formId', 'formVersion', 'status', 'contexts', 'caseAnalytics', 'cohortAnalytics'];
const CONTEXT_KEYS = ['system', 'code', 'display', 'rule'];
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = v => typeof v === 'string' && v.trim().length > 0;
const INDEX = 'cards.json', INDEX_FORMAT = 'vibe-form-card-index/1';
const sha = buf => require('crypto').createHash('sha256').update(buf).digest('hex');
const indexText = root => {
  const dir = path.join(root, 'cards');
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => n.endsWith('.json')).sort() : [];
  return JSON.stringify({ format: INDEX_FORMAT, cards: names.map(n => ({ formId: n.slice(0, -5), path: `cards/${n}`, sha256: sha(fs.readFileSync(path.join(dir, n))) })) }, null, 2) + '\n';
};
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function published(root) {
  const vcf = readJson(path.join(root, 'fhir/vcf/manifest.json'));
  const fhir = readJson(path.join(root, 'fhir/manifest.json'));
  return {
    forms: new Set(vcf.files.filter(f => f.role === 'form').map(f => `${f.id}@${f.version}`)),
    caseAnalytics: new Set(fhir.case.analytics.map(a => a.id)),
    cohortAnalytics: new Set(fhir.cohort.analytics.map(a => a.id)),
  };
}

function checkCard(card, name, known) {
  if (!isObj(card)) return ['must be an object'];
  const out = [];
  for (const k of Object.keys(card)) if (!KEYS.includes(k)) out.push(`unknown field ${k}`);
  if (card.format !== FORMAT) out.push(`format must be ${FORMAT}`);
  if (!isText(card.formId) || `${card.formId}.json` !== name) out.push('formId must match the file name');
  if (!known.forms.has(`${card.formId}@${card.formVersion}`) || !Number.isInteger(card.formVersion)) out.push(`unknown form ${card.formId}@${card.formVersion}`);
  if (card.status !== 'draft') out.push('status must be draft');
  if (!Array.isArray(card.contexts)) out.push('contexts must be a list');
  else {
    const seen = new Set();
    card.contexts.forEach((c, i) => {
      if (!isObj(c) || Object.keys(c).some(k => !CONTEXT_KEYS.includes(k)) || !CONTEXT_KEYS.every(k => isText(c[k]))) { out.push(`contexts[${i}] needs exactly ${CONTEXT_KEYS.join(', ')}, all text`); return; }
      const key = `${c.system}|${c.code}`;
      if (seen.has(key)) out.push(`contexts[${i}] repeats ${key}`);
      seen.add(key);
    });
  }
  for (const list of ['caseAnalytics', 'cohortAnalytics']) {
    const ids = card[list];
    if (!Array.isArray(ids)) { out.push(`${list} must be a list`); continue; }
    if (new Set(ids).size !== ids.length) out.push(`${list} repeats an id`);
    for (const id of ids) if (!known[list].has(id)) out.push(`${list}: ${id} is not in fhir/manifest.json`);
  }
  return out;
}

function checkCards(root = path.join(__dirname, '..'), { index = true } = {}) {
  const dir = path.join(root, 'cards');
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
  const known = published(root), errors = [];
  for (const name of names) {
    let card;
    try { card = readJson(path.join(dir, name)); } catch { errors.push(`cards/${name}: not readable JSON`); continue; }
    errors.push(...checkCard(card, name, known).map(e => `cards/${name}: ${e}`));
  }
  if (index) {
    let have = null;
    try { have = fs.readFileSync(path.join(root, INDEX), 'utf8'); } catch { /* missing */ }
    if (have !== indexText(root)) errors.push(`${INDEX}: ${have === null ? 'missing' : 'not current'}; run node scripts/check-cards.js --write`);
  }
  return { cards: names.length, errors };
}

module.exports = { checkCards, checkCard, published, indexText, FORMAT, INDEX_FORMAT };

if (require.main === module) {
  const args = process.argv.slice(2), write = args.includes('--write'), dir = args.find(a => a !== '--write');
  const root = dir ? path.resolve(dir) : path.join(__dirname, '..');
  const r = checkCards(root, { index: !write });
  if (write && !r.errors.length) fs.writeFileSync(path.join(root, INDEX), indexText(root));
  if (r.errors.length) { console.error(r.errors.join('\n')); process.exit(1); }
  console.log(`form cards: ${r.cards} checked, no errors`);
}
