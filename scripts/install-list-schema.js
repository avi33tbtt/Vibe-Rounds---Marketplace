'use strict';
// S7.12a: shape of the install list (install-list.json). PROTOTYPE. Synthetic data only. Not for clinical use.
//   validateInstallList(object) -> { ok, errors }     shape of the list alone; no file is read here (S7.12d checks files)
// The list says what an app may install: id, kind, version, status, checksum, path, which app it fits, what data it needs.
// Apps read this one file and never parse folders. Pure, no dependencies, no network.
// Run:  node scripts/install-list-schema.js <file.json> [...]   |   node scripts/install-list-schema.js --selftest
const fs = require('fs');
const { validateV2Fields, validateSchemaRev } = require('./package-v2-schema');   // S25.02: optional v2 fields, one schema

const FORMAT = 'vibe-market-install-list/1';
const KINDS = ['pathway', 'profile', 'analytic', 'disease-module', 'form', 'relation', 'module-link', 'analytics-spec', 'pack'];
const STATUSES = ['draft', 'starter', 'demo', 'reviewed', 'published', 'deprecated'];
const APPS = ['case', 'cohort', 'vcf'];
// S5.17a: VCF installs only these kinds; the first three are VCF's alone to need, so they must name it.
// S12.08a: a disease pack (packs/<id>/pack.json) is installed and activated in VCF only, so it must name vcf.
const VCF_KINDS = ['form', 'relation', 'module-link', 'pathway', 'pack'];
const VCF_ONLY_NEEDS = ['form', 'relation', 'module-link', 'pack'];
const ID = /^[A-Za-z][A-Za-z0-9._-]{0,80}$/;
const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,30}$/;
const CHECKSUM = /^sha256:[0-9a-f]{64}$/;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = v => typeof v === 'string' && v.trim() !== '' && v.length <= 200;
const safePath = p => typeof p === 'string' && p.length <= 300 && !p.startsWith('/') && !p.includes('\\') && !p.split('/').some(s => s === '' || s === '.' || s === '..');

function validateInstallList(l) {
  const errors = [];
  const bad = (at, m) => { errors.push(`${at}: ${m}`); };
  const fields = (o, at, required, optional = []) => {
    if (!isObj(o)) { bad(at, 'must be an object'); return false; }
    for (const k of required) if (!(k in o)) bad(`${at}.${k}`, 'is required');
    for (const k of Object.keys(o)) if (!required.includes(k) && !optional.includes(k)) bad(`${at}.${k}`, 'is not a field of this schema');
    return true;
  };
  if (!fields(l, 'list', ['format', 'entries'], ['schemaRev'])) return { ok: false, errors };
  for (const m of validateSchemaRev(l.schemaRev)) bad('list', m);
  if (l.format !== FORMAT) bad('list.format', `must be "${FORMAT}"`);
  if (!Array.isArray(l.entries)) { bad('list.entries', 'must be an array'); return { ok: false, errors }; }
  const seen = new Set();
  l.entries.forEach((e, i) => {
    const at = `entries[${i}]`;
    if (!fields(e, at, ['id', 'kind', 'version', 'status', 'checksum', 'path', 'fits', 'dataNeeds'], ['title', 'slicePath', 'sliceChecksum', 'publisher', 'origin', 'companions', 'technicalCheck', 'runtime', 'compatibleApps'])) return;
    if (typeof e.id !== 'string' || !ID.test(e.id)) bad(`${at}.id`, 'must be a plain id (letters, digits, . _ -)');
    if (!KINDS.includes(e.kind)) bad(`${at}.kind`, `must be one of ${KINDS.join(', ')}`);
    if (typeof e.version !== 'string' || !VERSION.test(e.version)) bad(`${at}.version`, 'must be a plain version text');
    if (!STATUSES.includes(e.status)) bad(`${at}.status`, `must be one of ${STATUSES.join(', ')}`);
    if (typeof e.checksum !== 'string' || !CHECKSUM.test(e.checksum)) bad(`${at}.checksum`, 'must be sha256: and 64 lowercase hex characters');
    if (!safePath(e.path)) bad(`${at}.path`, 'must be a relative path inside the repo (no .., no leading /)');
    if ('slicePath' in e && !safePath(e.slicePath)) bad(`${at}.slicePath`, 'must be a relative path inside the repo (no .., no leading /)');
    if ('sliceChecksum' in e && (!('slicePath' in e) || typeof e.sliceChecksum !== 'string' || !CHECKSUM.test(e.sliceChecksum))) bad(`${at}.sliceChecksum`, 'must be sha256: and 64 lowercase hex characters, beside a slicePath');
    if ('title' in e && !isText(e.title)) bad(`${at}.title`, 'must be non-empty text');
    if (!Array.isArray(e.fits) || e.fits.length === 0 || e.fits.some(a => !APPS.includes(a)) || new Set(e.fits).size !== e.fits.length) bad(`${at}.fits`, `must be a non-empty list of distinct values from ${APPS.join(', ')}`);
    if (!Array.isArray(e.dataNeeds) || e.dataNeeds.some(d => !isText(d)) || new Set(e.dataNeeds).size !== e.dataNeeds.length) bad(`${at}.dataNeeds`, 'must be a list of distinct non-empty texts (may be empty)');
    if (Array.isArray(e.fits) && KINDS.includes(e.kind)) {
      if (e.fits.includes('vcf') && !VCF_KINDS.includes(e.kind)) bad(`${at}.fits`, `vcf installs only ${VCF_KINDS.join(', ')}`);
      if (VCF_ONLY_NEEDS.includes(e.kind) && !e.fits.includes('vcf')) bad(`${at}.fits`, `a ${e.kind} entry must fit vcf`);
    }
    for (const m of validateV2Fields(e)) bad(at, m);
    // S25.03 (W74): the same topic from two publishers coexists; a clash inside one publisher (no publisher = unknown) is refused
    const key = `${e.kind}|${e.id}|${e.version}`;
    const owned = `${key}|${e.publisher || 'unknown'}`;
    if (seen.has(owned)) bad(`${at}`, `duplicate kind, id and version${e.publisher ? ` for publisher ${e.publisher}` : ''}: ${key}`);
    seen.add(owned);
  });
  return { ok: errors.length === 0, errors };
}

const example = () => ({
  format: FORMAT,
  entries: [{ id: 'dm2-comprehensive', kind: 'pathway', version: '1', status: 'starter', title: 'Type 2 diabetes comprehensive review',
    checksum: 'sha256:' + 'a'.repeat(64), path: 'fhir/case/pathways/dm2-comprehensive.json', fits: ['case'], dataNeeds: ['problems'] }],
});

function selftest() {
  const assert = require('node:assert');
  assert.deepStrictEqual(validateInstallList(example()), { ok: true, errors: [] });
  assert.deepStrictEqual(validateInstallList({ format: FORMAT, entries: [] }), { ok: true, errors: [] });
  const errs = f => { const x = example(); f(x); const r = validateInstallList(x); assert.strictEqual(r.ok, false); return r.errors.join(' | '); };
  assert.match(errs(x => { x.format = 'x'; }), /list\.format/);
  assert.match(errs(x => { x.extra = 1; }), /list\.extra/);
  assert.match(errs(x => { x.entries[0].kind = 'zip'; }), /kind/);
  assert.match(errs(x => { x.entries[0].status = 'ok'; }), /status/);
  assert.match(errs(x => { x.entries[0].checksum = 'sha256:abc'; }), /checksum/);
  assert.match(errs(x => { x.entries[0].checksum = 'sha256:' + 'A'.repeat(64); }), /checksum/);
  for (const p of ['../x.json', '/etc/x', 'a//b', 'a\\b', './a']) assert.match(errs(x => { x.entries[0].path = p; }), /path/);
  assert.match(errs(x => { x.entries[0].slicePath = '../s'; }), /slicePath/);
  assert.match(errs(x => { x.entries[0].fits = []; }), /fits/);
  assert.match(errs(x => { x.entries[0].fits = ['web']; }), /fits/);
  assert.match(errs(x => { x.entries[0].fits = ['case', 'case']; }), /fits/);
  assert.match(errs(x => { x.entries[0].dataNeeds = [1]; }), /dataNeeds/);
  assert.match(errs(x => { delete x.entries[0].dataNeeds; }), /dataNeeds.*required/);
  assert.match(errs(x => { x.entries.push({ ...x.entries[0] }); }), /duplicate/);
  assert.strictEqual(validateInstallList(null).ok, false);
  for (const kind of VCF_KINDS) { const x = example(); Object.assign(x.entries[0], { kind, fits: ['vcf'] }); assert.deepStrictEqual(validateInstallList(x), { ok: true, errors: [] }); }
  for (const kind of VCF_ONLY_NEEDS) assert.match(errs(x => { x.entries[0].kind = kind; }), /must fit vcf/);
  for (const kind of ['profile', 'analytic', 'disease-module']) assert.match(errs(x => { Object.assign(x.entries[0], { kind, fits: ['vcf'] }); }), /vcf installs only/);
  // S25.02: v2 is additive: schemaRev and the optional fields pass, a wrong value fails, today's list is unchanged
  { const x = example(); x.schemaRev = 2; Object.assign(x.entries[0], { publisher: 'vibe-rounds', origin: 'human', runtime: { requires: ['rule-eval'] } }); assert.deepStrictEqual(validateInstallList(x), { ok: true, errors: [] }); }
  assert.match(errs(x => { x.schemaRev = 3; }), /schemaRev/);
  assert.match(errs(x => { x.entries[0].publisher = 'A/B'; }), /publisher/);
  assert.match(errs(x => { x.entries[0].runtime = { requires: ['teleport'] }; }), /not defined/);
  // S25.03: two publishers may offer the same kind, id and version; one publisher may not
  { const x = example(); x.entries.push({ ...x.entries[0], publisher: 'lab-a' }, { ...x.entries[0], publisher: 'lab-b', path: 'fhir/case/pathways/other.json' }); assert.deepStrictEqual(validateInstallList(x), { ok: true, errors: [] }); }
  assert.match(errs(x => { x.entries.push({ ...x.entries[0], publisher: 'lab-a' }, { ...x.entries[0], publisher: 'lab-a' }); }), /duplicate.*lab-a/);
  console.log('scripts/install-list-schema.js selftest: ok');
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args[0] === '--selftest') selftest();
  else {
    let code = 0;
    for (const f of args) {
      let r; try { r = validateInstallList(JSON.parse(fs.readFileSync(f, 'utf8'))); } catch (e) { r = { ok: false, errors: ['cannot read or parse'] }; }
      console.log(`${f}: ${r.ok ? 'ok' : 'FAILED\n  ' + r.errors.join('\n  ')}`);
      if (!r.ok) code = 1;
    }
    process.exit(code);
  }
}
module.exports = { validateInstallList, FORMAT, KINDS, STATUSES, APPS, VCF_KINDS };
