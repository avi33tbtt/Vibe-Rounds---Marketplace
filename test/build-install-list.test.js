'use strict';
// S7.12b: install list from the manifest. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { run } = require('../scripts/build-install-list');

const root = path.join(__dirname, '..');
const copy = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'il-'));
  fs.cpSync(path.join(root, 'fhir'), path.join(d, 'fhir'), { recursive: true });
  return d;
};

test('the committed install-list.json is current and lists every manifest file once', () => {
  const r = run(root, true);
  assert.deepStrictEqual(r.problems, []);
  const m = JSON.parse(fs.readFileSync(path.join(root, 'fhir', 'manifest.json'), 'utf8'));
  assert.deepStrictEqual(r.list.entries.map(e => e.path).sort(), m.files.map(f => f.path).sort());
});
test('a missing install-list.json is reported by --check', () => {
  const d = copy();
  assert.ok(run(d, true).problems.some(p => /install-list\.json: missing/.test(p)));
});
test('a changed file is reported and nothing is written', () => {
  const d = copy();
  fs.appendFileSync(path.join(d, 'fhir', 'case', 'profiles', 'dm2.json'), ' ');
  const r = run(d, false);
  assert.ok(r.problems.some(p => /dm2\.json: checksum differs/.test(p)));
  assert.ok(!fs.existsSync(path.join(d, 'install-list.json')));
});
test('a missing file is reported', () => {
  const d = copy();
  fs.rmSync(path.join(d, 'fhir', 'cohort', 'modules', 'htn.json'));
  assert.ok(run(d, false).problems.some(p => /htn\.json: file is missing/.test(p)));
});
test('a stale list is reported by --check', () => {
  const d = copy();
  assert.deepStrictEqual(run(d, false).problems, []);
  const f = path.join(d, 'install-list.json');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('"starter"', '"draft"'));
  assert.ok(run(d, true).problems.some(p => /not current/.test(p)));
});
