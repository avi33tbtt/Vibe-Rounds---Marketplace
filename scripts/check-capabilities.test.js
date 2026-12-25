const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const { check, problems } = require('./check-capabilities');

const root = path.join(__dirname, '..');
const file = 'fhir/capabilities/logrank_two_group.json';
const good = JSON.parse(fs.readFileSync(path.join(root, file)));

test('published capabilities pass', () => assert.deepStrictEqual(check(root).problems, []));

test('broken manifests are reported', () => {
  assert.deepStrictEqual(problems(good, file), []);
  assert.ok(problems({ ...good, version: '1' }, file).length);
  assert.ok(problems({ ...good, integrity: { sha256: '' } }, file).length);
  assert.ok(problems({ ...good, execution_mode: undefined }, file).length);
  assert.ok(problems(good, 'fhir/capabilities/other.json').length);
});
