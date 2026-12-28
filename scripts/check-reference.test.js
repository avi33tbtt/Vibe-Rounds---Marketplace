const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { check, problems } = require('./check-reference');

const root = path.join(__dirname, '..');
const dir = path.join(root, 'fhir/reference/vibe-rounds');
const json = (name) => JSON.parse(fs.readFileSync(path.join(dir, name)));
// the published set with one file changed; the set's checksums are redone unless keepSums
const broken = (name, change, keepSums) => {
  const files = Object.fromEntries(['set', 'units', 'ranges', 'targets'].map((n) => [`${n}.json`, json(`${n}.json`)]));
  change(files[name]);
  const bytes = (n) => Buffer.from(JSON.stringify(files[n]));
  for (const p of Object.values(files['set.json'].packs)) {
    if (keepSums) break;
    p.bytes = bytes(p.file).length;
    p.sha256 = crypto.createHash('sha256').update(bytes(p.file)).digest('hex');
  }
  return problems('vibe-rounds', bytes);
};

test('the published sets pass', () => assert.deepStrictEqual(check(root).problems, []));

test('an unchanged copy passes', () => assert.deepStrictEqual(broken('set.json', () => {}), []));

test('broken sets are reported', () => {
  const bad = [
    ['set.json', (s) => { s.version = '1'; }],
    ['set.json', (s) => { s.status = 'reviewed'; }],
    ['set.json', (s) => { delete s.packs.targets; }],
    ['units.json', (p) => { p.rows[0].factor = 0; }],
    ['units.json', (p) => { p.version = '9.9.9'; }],
    ['ranges.json', (p) => { p.rows[0].low = 100; p.rows[0].high = 1; }],
    ['ranges.json', (p) => { delete p.rows[0].source; }],
    ['ranges.json', (p) => { p.rows.push(p.rows[0]); }],
    ['targets.json', (p) => { p.rows[0].code = '000000'; }]
  ];
  for (const [name, change] of bad) assert.ok(broken(name, change).length, `${name} ${change}`);
  assert.ok(broken('ranges.json', (p) => { p.rows[0].high = 6; }, true).some((p) => /differs from set\.json/.test(p)));
});
