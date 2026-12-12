'use strict';
// S12.07: the synthetic case generator. PROTOTYPE. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { generateCases, writeCases, checkCases, PackCaseError, OUTCOMES } = require('../scripts/pack-cases');

const rulesFile = path.join(__dirname, 'fixtures', 'pack-cases', 'rules.dm2.json');
const rules = () => JSON.parse(fs.readFileSync(rulesFile, 'utf8'));
const DAY = 86400000;
// days between `today` and the Observation (null: none) and the kind of condition, as VCF reads them
const shape = (c, today) => {
  const obs = c.bundle.entry.map(e => e.resource).find(r => r.resourceType === 'Observation');
  const cond = c.bundle.entry.map(e => e.resource).find(r => r.resourceType === 'Condition');
  return { condition: cond.code.coding[0].code, obsAgo: obs ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(obs.effectiveDateTime.slice(0, 10) + 'T00:00:00Z')) / DAY) : null };
};

test('the four standard outcomes, in order, with the expected result', () => {
  const g = generateCases(rules(), '2026-12-12');
  assert.deepStrictEqual(g.map(c => [c.outcome, c.expected]), [['signals-no-data', 'suggested'], ['signals-old-data', 'suggested'], ['signals-recent-data', 'not-suggested'], ['no-rule', 'nothing']]);
  assert.deepStrictEqual(g.map(c => shape(c, '2026-12-12')), [{ condition: '44054006', obsAgo: null }, { condition: '44054006', obsAgo: 120 }, { condition: '44054006', obsAgo: 30 }, { condition: '38341003', obsAgo: null }]);
});

test('a later date gives the same four outcomes (dates are relative to today)', () => {
  for (const today of ['2026-12-12', '2027-01-31', '2028-02-29']) {
    const w = rules().result.windowDays;
    const s = generateCases(rules(), today).map(c => shape(c, today));
    assert.strictEqual(s[0].obsAgo, null);
    assert.ok(s[1].obsAgo > w, 'old is older than the window');
    assert.ok(s[2].obsAgo < w, 'recent is inside the window');
    assert.strictEqual(s[3].condition, '38341003');
  }
});

test('every id is synthetic and each Bundle is a tagged collection with one Patient', () => {
  for (const c of generateCases(rules(), '2026-12-12')) {
    assert.strictEqual(c.bundle.type, 'collection');
    assert.strictEqual(c.bundle.meta.tag[0].code, 'synthetic');
    assert.strictEqual(c.bundle.entry.filter(e => e.resource.resourceType === 'Patient').length, 1);
    for (const e of c.bundle.entry) assert.match(e.resource.id, /^(pt|cond|obs)-synthetic-dm2-/);
    assert.match(c.file, /^synthetic-dm2-/);
  }
});

test('bad rules are named, not guessed', () => {
  const bad = f => { const r = rules(); f(r); return r; };
  for (const [what, r] of [['format', bad(r => { r.format = 'x'; })], ['window', bad(r => { r.result.windowDays = 1; })], ['recent', bad(r => { r.result.recentDaysAgo = 90; })], ['old', bad(r => { r.result.oldDaysAgo = 10; })], ['coding', bad(r => { delete r.result.coding.code; })], ['pack', bad(r => { r.pack = 'DM 2'; })]]) {
    assert.throws(() => generateCases(r, '2026-12-12'), PackCaseError, what);
  }
  assert.throws(() => generateCases(rules(), '2026-13-01'), PackCaseError);
});

test('written files check clean; a changed, missing, extra or stale file is named', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-cases-'));
  try {
    const index = writeCases(rulesFile, dir, '2026-12-12');
    assert.strictEqual(index.cases.length, OUTCOMES.length);
    assert.deepStrictEqual(checkCases(rulesFile, dir), []);
    const f = path.join(dir, 'synthetic-dm2-signals-old-data.json');
    const text = fs.readFileSync(f, 'utf8');
    fs.writeFileSync(f, text.replace('8.1', '9.9'));
    assert.match(checkCases(rulesFile, dir).join('\n'), /signals-old-data.json differs/);
    fs.writeFileSync(f, text); fs.rmSync(path.join(dir, 'synthetic-dm2-no-rule.json'));
    assert.match(checkCases(rulesFile, dir).join('\n'), /no-rule.json is missing/);
    writeCases(rulesFile, dir, '2026-12-12'); fs.writeFileSync(path.join(dir, 'extra.json'), '{}');
    assert.match(checkCases(rulesFile, dir).join('\n'), /extra.json is not a generated case/);
    fs.rmSync(path.join(dir, 'extra.json'));
    const changed = path.join(dir, 'rules.json'); fs.writeFileSync(changed, fs.readFileSync(rulesFile, 'utf8').replace('"windowDays": 90', '"windowDays": 60'));
    assert.match(checkCases(changed, dir).join('\n'), /rules.json changed/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// The EMR import checker is in another repo: used only when a clone is given (EMR_DIR), like the CCIS tests.
test('the cases pass the EMR import checker', { skip: !process.env.EMR_DIR }, () => {
  const { checkBundle } = require(path.join(process.env.EMR_DIR, 'src', 'import', 'check-bundle.js'));
  for (const c of generateCases(rules(), '2026-12-12')) { const r = checkBundle(c.bundle); assert.deepStrictEqual(r.problems, [], c.file); }
});
