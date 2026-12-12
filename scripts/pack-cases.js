'use strict';
// S12.07: synthetic case generator for a disease pack (docs/DISEASE_PACK.md section 5). PROTOTYPE. Synthetic data only. Not for clinical use.
//   generateCases(rules, today) -> [{ outcome, expected, file, bundle }]   (pure; `today` is a "YYYY-MM-DD" string)
//   writeCases(rulesFile, outDir, today)   writes one Bundle per outcome plus index.json (asOf, outcomes, expected, sha256)
//   checkCases(rulesFile, outDir)          regenerates with the asOf in index.json and compares bytes; returns a list of faults
// Command line:  node scripts/pack-cases.js <rules.json> [--out <dir>] [--today YYYY-MM-DD] [--check]
//   default out dir: <folder of rules.json>/generated ; default today: the real date (UTC).
// The four standard outcomes (all dates are "N days before today", so a later run gives the same four outcomes):
//   signals-no-data     the trigger is present, the result is missing                       -> suggested
//   signals-old-data    the result is older than the window (window + 30 days by default)   -> suggested
//   signals-recent-data the result is inside the window (a third of it by default)          -> not suggested
//   no-rule             a patient the pack does not concern (condition of `noRule`)         -> nothing suggested
// Output is a FHIR R4 `collection` Bundle with one Patient, tagged synthetic; every id starts with `synthetic-<pack>-<outcome>`.
// Self-test:  node scripts/pack-cases.js --selftest
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FORMAT = 'vibe-pack-case-rules/1', INDEX_FORMAT = 'vibe-pack-cases-index/1';
const PACK = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const OUTCOMES = ['signals-no-data', 'signals-old-data', 'signals-recent-data', 'no-rule'];
const EXPECTED = { 'signals-no-data': 'suggested', 'signals-old-data': 'suggested', 'signals-recent-data': 'not-suggested', 'no-rule': 'nothing' };
const TAG = { system: 'urn:vcf:tag', code: 'synthetic', display: 'Synthetic test data, not a real patient' };

class PackCaseError extends Error { constructor(message) { super(message); this.code = 'bad-rules'; } }
const fail = m => { throw new PackCaseError(m); };
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const str = v => typeof v === 'string' && v.length > 0;
const int = v => Number.isInteger(v) && v >= 0 && v <= 40000;

function dayMs(date) { const t = Date.parse(`${date}T00:00:00Z`); if (!DATE.test(date) || Number.isNaN(t)) fail(`today must be a real date YYYY-MM-DD, not ${JSON.stringify(date)}`); return t; }
function daysAgo(today, n) { return new Date(dayMs(today) - n * 86400000).toISOString().slice(0, 10); }
const sha = text => `sha256:${crypto.createHash('sha256').update(text).digest('hex')}`;

function coding(c, where) {
  if (!isObj(c) || !str(c.system) || !str(c.code)) fail(`${where}: coding needs a system and a code`);
  return { system: c.system, code: c.code, ...(str(c.display) ? { display: c.display } : {}) };
}

// Checks the rules file and fills the defaults; throws PackCaseError naming the first fault.
function normalise(rules) {
  if (!isObj(rules) || rules.format !== FORMAT) fail(`format must be ${FORMAT}`);
  if (!str(rules.pack) || !PACK.test(rules.pack)) fail('pack must be a pack id such as dm2');
  const t = rules.trigger, r = rules.result, n = rules.noRule;
  if (!isObj(t) || t.resourceType !== 'Condition') fail('trigger.resourceType must be "Condition" (the only trigger kind so far)');
  if (!isObj(r)) fail('result is missing');
  if (!isObj(n)) fail('noRule is missing');
  if (!int(t.onsetDaysAgo)) fail('trigger.onsetDaysAgo must be a whole number of days');
  if (!int(n.onsetDaysAgo)) fail('noRule.onsetDaysAgo must be a whole number of days');
  if (!int(r.windowDays) || r.windowDays < 3) fail('result.windowDays must be a whole number of days, at least 3');
  if (typeof r.value !== 'number' || !Number.isFinite(r.value) || !str(r.unit)) fail('result needs a numeric value and a unit');
  if (!['laboratory', 'vital-signs'].includes(r.category)) fail('result.category must be "laboratory" or "vital-signs"');
  const recent = r.recentDaysAgo === undefined ? Math.floor(r.windowDays / 3) : r.recentDaysAgo;
  const old = r.oldDaysAgo === undefined ? r.windowDays + 30 : r.oldDaysAgo;
  if (!int(recent) || recent >= r.windowDays) fail('result.recentDaysAgo must be inside the window');
  if (!int(old) || old <= r.windowDays) fail('result.oldDaysAgo must be older than the window');
  if (old >= t.onsetDaysAgo) fail('result.oldDaysAgo must be after the trigger onset');
  return { pack: rules.pack, trigger: { ...t, coding: coding(t.coding, 'trigger') }, result: { ...r, coding: coding(r.coding, 'result'), recent, old }, noRule: { ...n, coding: coding(n.coding, 'noRule') } };
}

function bundleFor(rules, outcome, today) {
  const id = `synthetic-${rules.pack}-${outcome}`;
  const patient = `pt-${id}`.slice(0, 64);
  const ref = `Patient/${patient}`;
  const entry = (type, rid, resource) => ({ fullUrl: `http://example.org/fhir/${type}/${rid}`, resource: { resourceType: type, id: rid, ...resource } });
  const cond = (c, ago) => entry('Condition', `cond-${id}`.slice(0, 64), {
    clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }] },
    verificationStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-ver-status', code: 'confirmed' }] },
    code: { coding: [c] }, subject: { reference: ref }, onsetDateTime: daysAgo(today, ago) });
  const entries = [entry('Patient', patient, { gender: 'male', birthDate: '1960-11-15' })];
  if (outcome === 'no-rule') entries.push(cond(rules.noRule.coding, rules.noRule.onsetDaysAgo));
  else {
    entries.push(cond(rules.trigger.coding, rules.trigger.onsetDaysAgo));
    if (outcome !== 'signals-no-data') {
      const ago = outcome === 'signals-old-data' ? rules.result.old : rules.result.recent;
      entries.push(entry('Observation', `obs-${id}`.slice(0, 64), {
        status: 'final',
        category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: rules.result.category }] }],
        code: { coding: [rules.result.coding] }, subject: { reference: ref },
        effectiveDateTime: `${daysAgo(today, ago)}T09:00:00Z`,
        valueQuantity: { value: rules.result.value, unit: rules.result.unit, system: 'http://unitsofmeasure.org', code: rules.result.unit } }));
    }
  }
  return { resourceType: 'Bundle', id: `fx-${id}`.slice(0, 64), meta: { tag: [TAG] }, type: 'collection', entry: entries };
}

function generateCases(rules, today) {
  const n = normalise(rules);
  dayMs(today);
  return OUTCOMES.map(outcome => ({ outcome, expected: EXPECTED[outcome], file: `synthetic-${n.pack}-${outcome}.json`, bundle: bundleFor(n, outcome, today) }));
}

const render = b => JSON.stringify(b, null, 2) + '\n';
const todayUtc = () => new Date().toISOString().slice(0, 10);
const readRules = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fail(`${file} is missing or not JSON`); } };

function writeCases(rulesFile, outDir, today = todayUtc()) {
  const rules = readRules(rulesFile), cases = generateCases(rules, today);
  fs.mkdirSync(outDir, { recursive: true });
  const index = { format: INDEX_FORMAT, pack: rules.pack, asOf: today, rules: sha(fs.readFileSync(rulesFile, 'utf8')),
    cases: cases.map(c => ({ outcome: c.outcome, expected: c.expected, file: c.file, sha256: sha(render(c.bundle)) })) };
  for (const c of cases) fs.writeFileSync(path.join(outDir, c.file), render(c.bundle));
  fs.writeFileSync(path.join(outDir, 'index.json'), render(index));
  return index;
}

// Faults found (empty: the committed files are exactly what the rules produce for the recorded date).
function checkCases(rulesFile, outDir) {
  const faults = [];
  let index = null;
  try { index = JSON.parse(fs.readFileSync(path.join(outDir, 'index.json'), 'utf8')); } catch (e) { return ['index.json is missing or not JSON']; }
  if (!index || index.format !== INDEX_FORMAT || !DATE.test(index.asOf)) return ['index.json has an unknown format or no asOf date'];
  let cases;
  try { cases = generateCases(readRules(rulesFile), index.asOf); } catch (e) { if (e instanceof PackCaseError) return [e.message]; throw e; }
  if (index.rules !== sha(fs.readFileSync(rulesFile, 'utf8'))) faults.push('rules.json changed since the cases were generated');
  for (const c of cases) {
    let text = null;
    try { text = fs.readFileSync(path.join(outDir, c.file), 'utf8'); } catch (e) { faults.push(`${c.file} is missing`); continue; }
    if (text !== render(c.bundle)) faults.push(`${c.file} differs from what the rules produce for ${index.asOf}`);
    const listed = (index.cases || []).find(x => x.file === c.file);
    if (!listed || listed.sha256 !== sha(text) || listed.expected !== c.expected) faults.push(`${c.file} is not listed correctly in index.json`);
  }
  const known = new Set([...cases.map(c => c.file), 'index.json']);
  for (const f of fs.readdirSync(outDir)) if (!known.has(f)) faults.push(`${f} is not a generated case`);
  return faults;
}

module.exports = { generateCases, writeCases, checkCases, normalise, PackCaseError, OUTCOMES, EXPECTED };

if (require.main === module) {
  const a = process.argv.slice(2);
  if (a.includes('--selftest')) {
    const assert = require('assert'), os = require('os');
    const rules = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'test', 'fixtures', 'pack-cases', 'rules.dm2.json'), 'utf8'));
    const g = generateCases(rules, '2026-12-12');
    assert.deepStrictEqual(g.map(c => c.outcome), OUTCOMES);
    assert.strictEqual(g[2].bundle.entry[2].resource.effectiveDateTime, '2026-11-12T09:00:00Z');
    assert.throws(() => generateCases({ ...rules, pack: 'Bad' }, '2026-12-12'), PackCaseError);
    console.log('scripts/pack-cases.js selftest: ok');
  } else {
    const opt = n => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : null; };
    const rulesFile = a.find((x, i) => !x.startsWith('--') && (i === 0 || !['--out', '--today'].includes(a[i - 1])));
    if (!rulesFile) { console.error('usage: node scripts/pack-cases.js <rules.json> [--out <dir>] [--today YYYY-MM-DD] [--check]'); process.exit(2); }
    const out = opt('--out') || path.join(path.dirname(rulesFile), 'generated');
    try {
      if (a.includes('--check')) {
        const faults = checkCases(rulesFile, out);
        if (faults.length) { console.error(faults.join('\n')); process.exit(1); }
        console.log('pack cases: ok');
      } else { const i = writeCases(rulesFile, out, opt('--today') || todayUtc()); console.log(`wrote ${i.cases.length} cases for ${i.pack}, as of ${i.asOf}, into ${out}`); }
    } catch (e) { if (e instanceof PackCaseError) { console.error(e.message); process.exit(1); } throw e; }
  }
}
