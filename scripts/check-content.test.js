const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os');
const { check } = require('./check-content');

const root = path.join(__dirname, '..');
// problems of a copy of the market with one JSON file changed
const broken = (file, change) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'market-'));
  for (const p of ['fhir', 'catalog.json', 'scripts/catalog-diseases.js']) fs.cpSync(path.join(root, p), path.join(dir, p), { recursive: true });
  const data = JSON.parse(fs.readFileSync(path.join(dir, file)));
  change(data);
  fs.writeFileSync(path.join(dir, file), JSON.stringify(data));
  return check(dir).join('\n');
};

test('the published content passes', () => assert.deepStrictEqual(check(root), []));

test('deliberately broken files fail', () => {
  const profile = 'fhir/case/profiles/copd.json', module = 'fhir/cohort/modules/copd.json';
  assert.match(broken('fhir/case/pathways/copd.json', (c) => { delete c.steps; }), /every step needs/);
  assert.match(broken(profile, (c) => { c.template = 'nothing'; }), /template must name a pathway/);
  assert.match(broken(profile, (c) => { delete c.generator.labs[0].unit; }), /generator\.labs\[0\]/);
  assert.match(broken(profile, (c) => { c.generator.minAge = 90; }), /valid range/);
  assert.match(broken(module, (c) => { delete c.condition; }), /condition needs/);
  assert.match(broken(module, (c) => { c.title = 'Renamed'; }), /diseases is out of date/);
  assert.match(broken('fhir/cohort/modules/rules/dm2.rules.json', (c) => { delete c.thresholds; }), /thresholds is required/);
});

test('a module may have no labs only when it has no control target', () => {
  const file = 'fhir/cohort/modules/copd.json';
  assert.match(broken(file, (c) => { c.labs = []; }), /labs is required/);
  assert.match(broken(file, (c) => { delete c.labs; }), /labs is required/);
  assert.doesNotMatch(broken(file, (c) => { c.labs = []; delete c.control; delete c.bpControl; }), /labs is required/);
});
