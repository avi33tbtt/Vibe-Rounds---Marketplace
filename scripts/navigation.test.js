const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { build, text, STAGES } = require('./navigation');
const root = path.join(__dirname, '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const nav = build(root);
const forms = [...nav.general.forms, ...nav.diseases.flatMap((d) => d.stages.flatMap((s) => s.forms))];
const key = (a) => a.path || `${a.scope}/${a.id}`;
const connected = forms.flatMap((f) => [...f.connected.case, ...f.connected.cohort]).map(key);
const independent = [...nav.diseases.flatMap((d) => [...d.independent.case, ...d.independent.cohort]), ...nav.general.case, ...nav.general.cohort].map(key);
const all = JSON.stringify(nav);
const list = (d) => (fs.existsSync(path.join(root, d)) ? fs.readdirSync(path.join(root, d)).filter((f) => f.endsWith('.json')).map((f) => `${d}/${f}`) : []);

test('the committed file is up to date and checksummed', () => {
  const bytes = fs.readFileSync(path.join(root, 'fhir/navigation.json'));
  assert.strictEqual(bytes.toString(), text(root));
  const entry = read('fhir/manifest.json').files.find((f) => f.path === 'fhir/navigation.json');
  assert.deepStrictEqual([entry.role, entry.bytes, entry.sha256], ['navigation', bytes.length, crypto.createHash('sha256').update(bytes).digest('hex')]);
});

test('every form, pathway, module and analytic appears', () => {
  for (const d of ['fhir/case/pathways', 'fhir/case/profiles', 'fhir/cohort/modules', 'fhir/pathways', 'fhir/analytics']) for (const p of list(d)) assert.ok(all.includes(`"${p}"`), p);
  for (const id of fs.readdirSync(path.join(root, 'fhir/forms'))) assert.ok(forms.some((f) => f.id === id && f.package), id);
  for (const e of read('emr/manifest.json').files) assert.ok(forms.some((f) => f.emr.some((v) => v.path === e.path)), e.path);
  const seen = new Set([...connected, ...independent]);
  for (const s of read('catalog.json').sections) for (const g of s.groups.filter((x) => x.id === 'analytics')) for (const sc of g.scopes) for (const e of sc.entries) assert.ok(seen.has(`${sc.id}/${e.id}`), e.key);
  for (const p of list('fhir/case/pathways')) for (const s of read(p).steps) assert.ok(seen.has(`case/${s.analytic}`), `${p} ${s.analytic}`);
  for (const p of list('fhir/cohort/modules')) { const m = read(p); for (const a of m.analytics || []) assert.ok(seen.has(`cohort/${m.key.replaceAll('-', '_')}_${a.id || a}`), `${p} ${a.id || a}`); }
});

test('diseases are A to Z and stages in journey order', () => {
  const titles = nav.diseases.map((d) => d.title);
  assert.deepStrictEqual(titles, [...titles].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
  const order = STAGES.map(([id]) => id);
  for (const d of nav.diseases) { const at = d.stages.map((s) => order.indexOf(s.id)); assert.deepStrictEqual(at, [...at].sort((a, b) => a - b), d.id); }
  assert.deepStrictEqual(nav.general.forms, [], 'place every form in navigation-forms.json');
});

test('connected and independent match the links', () => {
  assert.deepStrictEqual(independent.filter((k) => connected.includes(k)), []);
  const form = (id) => forms.find((f) => f.id === id);
  const htn = form('hypertension-follow-up').connected;
  assert.ok(htn.case.some((a) => a.id === 'htn-bp-control') && htn.cohort.length && htn.cohort.every((a) => a.id.startsWith('htn_')));
  for (const l of read('emr/links.json').forms) for (const p of l.analytics) assert.ok([...form(l.id).connected.case, ...form(l.id).connected.cohort].some((a) => a.path === p), p);
  const linked = (f) => (f.package && read(f.package.path).links) || read('emr/links.json').forms.some((l) => l.id === f.id);
  for (const f of forms) if (!linked(f)) assert.deepStrictEqual(f.connected, { case: [], cohort: [] }, f.id);
});
