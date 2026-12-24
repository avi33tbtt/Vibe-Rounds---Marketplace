const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { check, luhn, verhoeff } = require('./check-forms');
const root = path.join(__dirname, '..'), dir = 'fhir/forms/dm2-monitoring';

// A copy of the content with one change; hashes are refreshed so only the intended fault remains.
function broken(file, change) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forms-'));
  fs.cpSync(path.join(root, 'fhir'), path.join(tmp, 'fhir'), { recursive: true });
  const read = p => JSON.parse(fs.readFileSync(path.join(tmp, p))), write = (p, v) => fs.writeFileSync(path.join(tmp, p), JSON.stringify(v));
  const entry = p => { const b = fs.readFileSync(path.join(tmp, p)); return { sha256: crypto.createHash('sha256').update(b).digest('hex'), bytes: b.length }; };
  const value = read(`${dir}/${file}`); change(value); write(`${dir}/${file}`, value);
  const pkg = read(`${dir}/manifest.json`);
  if (file !== 'manifest.json') { Object.assign(pkg.files.find(f => f.path === file), entry(`${dir}/${file}`)); write(`${dir}/manifest.json`, pkg); }
  const main = read('fhir/manifest.json');
  for (const f of main.files) if (f.path.startsWith(dir)) Object.assign(f, entry(f.path));
  write('fhir/manifest.json', main);
  return check(tmp);
}

test('the content passes', () => assert.deepStrictEqual(check(), []));
test('check digits', () => { assert.ok(luhn('4548-4') && !luhn('4548-5')); assert.ok(verhoeff('44054006') && !verhoeff('44054007')); });
test('broken fixtures fail', () => {
  assert.match(broken('manifest.json', m => { m.status = 'reviewed'; }).join(), /review\.by/);
  assert.match(broken('questionnaire.json', q => { q.item[0].item[0].code[0].code = '4548-5'; }).join(), /bad or uncheckable code/);
  assert.match(broken('questionnaire.json', q => { delete q.item; }).join(), /no items/);
  assert.match(broken('rules.json', r => { delete r.action[0].textEquivalent; }).join(), /review label/);
});
test('links must point to published analytics', () => {
  assert.match(broken('manifest.json', m => { m.links = { case: { pathway: 'none', profile: 'none' } }; }).join(), /not listed with role/);
  assert.match(broken('manifest.json', m => { m.links = { case: { pathway: 'ckd', profile: 'dm2' } }; }).join(), /another pathway/);
  assert.match(broken('manifest.json', m => { m.links = {}; }).join(), /name case, cohort/);
  assert.deepStrictEqual(broken('manifest.json', m => { m.links = { case: { pathway: 'ckd', profile: 'ckd' }, cohort: { module: 'ckd' } }; }), []);
});
