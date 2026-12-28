const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os');
const { update } = require('./update-checksums');

const root = path.join(__dirname, '..');
const copy = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'market-'));
  for (const p of ['fhir', 'catalog.json']) fs.cpSync(path.join(root, p), path.join(dir, p), { recursive: true });
  return dir;
};
const files = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'fhir/manifest.json'))).files;

test('the published checksums are already up to date', () => assert.deepStrictEqual(update(copy()), []));

test('a changed file and a new module are recorded in both lists', () => {
  const dir = copy(), changed = 'fhir/case/profiles/copd.json', added = 'fhir/cohort/modules/trial.json';
  fs.appendFileSync(path.join(dir, changed), '\n');
  fs.writeFileSync(path.join(dir, added), '{}\n');
  assert.deepStrictEqual(update(dir), ['fhir/manifest.json', 'catalog.json']);
  assert.strictEqual(files(dir).find((f) => f.path === changed).bytes, fs.statSync(path.join(dir, changed)).size);
  assert.strictEqual(files(dir).find((f) => f.path === added).role, 'disease-module');
  assert.ok(fs.readFileSync(path.join(dir, 'catalog.json'), 'utf8').includes(files(dir).find((f) => f.path === changed).sha256));
});
