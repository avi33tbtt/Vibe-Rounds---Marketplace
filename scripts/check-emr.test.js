const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { check } = require('./check-emr');

const form = { format: 'vcei-form/1', id: 'x', version: '0.1.0', status: 'draft', title: 'X', contexts: [],
  sections: [{ id: 's', title: 'S', fields: [{ id: 'q', label: 'Q', record: 'Observation', type: 'string' }] }] };

function repo(value, change = e => e) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emr-')), text = JSON.stringify(value), at = 'emr/forms/x/0.1.0.json';
  fs.mkdirSync(path.join(root, 'emr/forms/x'), { recursive: true });
  fs.writeFileSync(path.join(root, at), text);
  const entry = change({ path: at, id: 'x', version: '0.1.0', bytes: Buffer.byteLength(text), sha256: crypto.createHash('sha256').update(text).digest('hex') });
  fs.writeFileSync(path.join(root, 'emr/manifest.json'), JSON.stringify({ format: 'vcei-emr-manifest/1', files: [entry] }));
  return root;
}

test('a listed form passes; a changed checksum or unknown key fails', () => {
  assert.deepEqual(check(repo(form)), []);
  assert.match(check(repo(form, e => ({ ...e, sha256: '0' }))).join(), /differs/);
  assert.match(check(repo({ ...form, script: 'x' })).join(), /unknown key script/);
});

test('a review names a published form version, a person and a date', () => {
  const run = review => {
    const root = repo(form);
    fs.writeFileSync(path.join(root, 'emr/reviews.json'), JSON.stringify({ format: 'vcei-emr-reviews/1', reviews: [review] }));
    return check(root).join();
  };
  const good = { id: 'x', version: '0.1.0', by: 'A', date: '2026-12-27' };
  assert.equal(run(good), '');
  assert.match(run({ ...good, version: '0.2.0' }), /no form/);
  assert.match(run({ ...good, by: ' ' }), /required/);
  assert.match(run({ ...good, date: 'today' }), /required/);
});
