const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { check } = require('./check-analytics');

function repo(record, listed = true) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'an-'));
  const write = (p, v) => { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), JSON.stringify(v)); };
  const file = `fhir/analytics/${record.scope}-${record.id}.json`;
  write(file, record);
  write('fhir/cohort/modules/htn.json', { analytics: ['control'] });
  write('fhir/manifest.json', { files: [{ path: file, role: 'analytic' }] });
  write('catalog.json', { sections: [], analytics: listed ? [{ path: file, id: record.id, scope: record.scope, runsAs: record.runsAs }] : [] });
  return root;
}
const good = { format: 'vcei-analytic/1', id: 'vcei-a', scope: 'cohort', title: 'A', status: 'draft', runsAs: ['control'], requires: 'htn' };

test('a good record passes', () => assert.deepEqual(check(repo(good)), []));
test('unknown analytic, unlisted record and unknown case id fail', () => {
  assert.match(check(repo({ ...good, runsAs: ['magic'] })).join(), /no analytic magic/);
  assert.match(check(repo(good, false)).join(), /catalog\.json/);
  assert.match(check(repo({ ...good, scope: 'case', requires: undefined, runsAs: ['nope'] })).join(), /Case app has no analytic/);
});
test('a reviewed record needs review.by and review.date', () => {
  const reviewed = { ...good, status: 'reviewed' };
  assert.match(check(repo(reviewed)).join(), /review\.by/);
  assert.deepEqual(check(repo({ ...reviewed, review: { by: 'A', date: '2026-12-27' } })), []);
});
