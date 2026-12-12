'use strict';
// S13.06.2: the disease pack checker (part of S12.05). PROTOTYPE. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { checkPack } = require('../scripts/check-pack');
const { sample } = require('../scripts/pack-schema');

const sha = s => 'sha256:' + crypto.createHash('sha256').update(s).digest('hex');
const write = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof o === 'string' ? o : JSON.stringify(o, null, 2)); };

// a small repo root: a Cohort module and a Case profile (both with a generator block), a pathway, an install list; plus pack `ckd`
function world(mod = (m) => m) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-'));
  const files = {
    'fhir/cohort/modules/ckd.json': { key: 'ckd', generator: { cohortShare: 0.3 } },
    'fhir/case/profiles/ckd.json': { key: 'ckd', generator: { minAge: 45 } },
    'fhir/case/pathways/ckd.json': { key: 'ckd', steps: [] }
  };
  const entries = [];
  const reg = (kind, id, version, p) => { const text = JSON.stringify(files[p], null, 2); write(path.join(root, p), text); entries.push({ id, kind, version, status: 'draft', checksum: sha(text), path: p, fits: [] }); };
  reg('disease-module', 'ckd', '0.1.0', 'fhir/cohort/modules/ckd.json');
  reg('profile', 'ckd', 'unversioned', 'fhir/case/profiles/ckd.json');
  reg('pathway', 'ckd', 'unversioned', 'fhir/case/pathways/ckd.json');
  write(path.join(root, 'install-list.json'), { format: 'vibe-market-install-list/1', entries });
  const by = k => entries.find(e => e.kind === k);
  const part = e => ({ id: e.id, version: e.version, checksum: e.checksum });
  const pack = sample();
  pack.parts = { relations: [], forms: [], pathways: [part(by('pathway'))], caseProfiles: [part(by('profile'))], caseModules: [], cohortModules: [part(by('disease-module'))], elements: [] };
  mod(pack, root);
  write(path.join(root, 'packs', 'ckd', 'pack.json'), pack);
  write(path.join(root, 'packs', 'ckd', 'cases', 'rules.json'), { format: 'vibe-pack-case-rules/1' });
  return { root, dir: path.join(root, 'packs', 'ckd'), entries };
}
const msgs = r => r.faults.map(f => `${f.at}: ${f.message}`).join('\n');

test('a good pack passes', () => {
  const w = world(); const r = checkPack(w.dir, { root: w.root });
  assert.deepStrictEqual(r.faults, []); assert.strictEqual(r.ok, true);
});

test('a Cohort module with no generator block is named', () => {
  const w = world(); const f = path.join(w.root, 'fhir/cohort/modules/ckd.json');
  const text = JSON.stringify({ key: 'ckd' }); write(f, text);
  const il = JSON.parse(fs.readFileSync(path.join(w.root, 'install-list.json'), 'utf8')); il.entries.find(e => e.kind === 'disease-module').checksum = sha(text);
  write(path.join(w.root, 'install-list.json'), il);
  const pk = JSON.parse(fs.readFileSync(path.join(w.dir, 'pack.json'), 'utf8')); pk.parts.cohortModules[0].checksum = sha(text); write(path.join(w.dir, 'pack.json'), pk);
  const r = checkPack(w.dir, { root: w.root });
  assert.strictEqual(r.ok, false);
  assert.match(msgs(r), /parts\.cohortModules: ckd: has no `generator` block \(fhir\/cohort\/modules\/ckd\.json\)/);
  assert.doesNotMatch(msgs(r), /caseProfiles/);
});

test('a Case profile with no generator block is named too', () => {
  const w = world(); const f = path.join(w.root, 'fhir/case/profiles/ckd.json'); const text = JSON.stringify({ key: 'ckd', generator: 'x' }); write(f, text);
  const il = JSON.parse(fs.readFileSync(path.join(w.root, 'install-list.json'), 'utf8')); il.entries.find(e => e.kind === 'profile').checksum = sha(text); write(path.join(w.root, 'install-list.json'), il);
  const pk = JSON.parse(fs.readFileSync(path.join(w.dir, 'pack.json'), 'utf8')); pk.parts.caseProfiles[0].checksum = sha(text); write(path.join(w.dir, 'pack.json'), pk);
  assert.match(msgs(checkPack(w.dir, { root: w.root })), /parts\.caseProfiles: ckd: has no `generator` block/);
});

test('a part that is not released, or has another version or checksum, is named', () => {
  const a = world(p => { p.parts.cohortModules[0].id = 'nope'; });
  assert.match(msgs(checkPack(a.dir, { root: a.root })), /nope@0\.1\.0: is not in the install list/);
  const b = world(p => { p.parts.cohortModules[0].version = '0.2.0'; });
  assert.match(msgs(checkPack(b.dir, { root: b.root })), /ckd@0\.2\.0: is not in the install list/);
  const c = world(p => { p.parts.cohortModules[0].checksum = 'sha256:' + '0'.repeat(64); });
  assert.match(msgs(checkPack(c.dir, { root: c.root })), /is not the released one/);
});

test('a released file that changed on disk is named', () => {
  const w = world(); write(path.join(w.root, 'fhir/case/pathways/ckd.json'), '{"key":"ckd","steps":[1]}');
  assert.match(msgs(checkPack(w.dir, { root: w.root })), /no longer has its released checksum/);
});

test('every fault is listed, not only the first', () => {
  const w = world(p => { p.parts.cohortModules[0].checksum = 'sha256:' + '1'.repeat(64); p.parts.pathways[0].id = 'gone'; p.synthetic.rules = 'cases/missing.json'; p.id = 'x'; });
  const m = msgs(checkPack(w.dir, { root: w.root }));
  for (const re of [/is not the released one/, /gone@unversioned: is not in the install list/, /missing\.json is missing/, /must be the folder name/]) assert.match(m, re);
});

test('a bad manifest is reported with its schema faults, a missing one by name', () => {
  const w = world(p => { p.parts.cohortModules = []; p.parts.caseProfiles = []; });
  assert.match(msgs(checkPack(w.dir, { root: w.root })), /needs a synthetic data generator/);
  assert.match(msgs(checkPack(path.join(w.root, 'packs', 'none'), { root: w.root })), /there is no pack\.json/);
});

test('review rule: a reviewed pack cannot hold a draft part', () => {
  const w = world(p => { p.status = 'reviewed'; p.governance.reviewer = 'A. Reviewer'; p.governance.reviewedOn = '2026-12-12'; });
  assert.match(msgs(checkPack(w.dir, { root: w.root })), /the part is draft, so the pack cannot be reviewed/);
});

test('dependsOn: must exist with that exact version; a cycle is named', () => {
  const w = world(p => { p.dependsOn = [{ pack: 'core', version: '0.1.0' }]; });
  assert.match(msgs(checkPack(w.dir, { root: w.root })), /no pack core in/);
  const mk = (id, dep, version = '0.1.0') => { const p = sample(); p.id = id; p.version = version; p.dependsOn = dep ? [{ pack: dep, version: '0.1.0' }] : []; return p; };
  const a = world(); const base = path.join(a.root, 'packs');
  const good = JSON.parse(fs.readFileSync(path.join(a.dir, 'pack.json'), 'utf8'));
  for (const [id, dep] of [['aa', 'bb'], ['bb', 'aa']]) { const p = { ...good, id, dependsOn: [{ pack: dep, version: '0.1.0' }] }; write(path.join(base, id, 'pack.json'), p); write(path.join(base, id, 'cases', 'rules.json'), {}); }
  assert.match(msgs(checkPack(path.join(base, 'aa'), { root: a.root })), /makes a cycle/);
  const v = world(p => { p.dependsOn = [{ pack: 'dep', version: '0.2.0' }]; });
  write(path.join(v.root, 'packs', 'dep', 'pack.json'), { ...JSON.parse(fs.readFileSync(path.join(v.dir, 'pack.json'), 'utf8')), id: 'dep', version: '0.1.0', dependsOn: [] });
  assert.match(msgs(checkPack(v.dir, { root: v.root })), /the pack is at version 0\.1\.0/);
});

test('the real released CKD files make a passing pack, and the command line says so', () => {
  const repo = path.join(__dirname, '..');
  const il = JSON.parse(fs.readFileSync(path.join(repo, 'install-list.json'), 'utf8')).entries;
  const get = (kind, id, version) => il.find(e => e.kind === kind && e.id === id && e.version === version);
  const part = e => ({ id: e.id, version: e.version, checksum: e.checksum });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ckd-')), dir = path.join(tmp, 'ckd');
  const pack = sample();
  pack.parts = { relations: [], forms: [], pathways: [part(get('pathway', 'ckd', 'unversioned'))], caseProfiles: [part(get('profile', 'ckd', 'unversioned'))], caseModules: [], cohortModules: [part(get('disease-module', 'ckd', '0.1.0'))], elements: [] };
  write(path.join(dir, 'pack.json'), pack); write(path.join(dir, 'cases', 'rules.json'), {});
  const r = checkPack(dir); assert.deepStrictEqual(r.faults, []);
  const cli = spawnSync(process.execPath, [path.join(repo, 'scripts', 'check-pack.js'), dir], { encoding: 'utf8' });
  assert.strictEqual(cli.status, 0, cli.stdout); assert.match(cli.stdout, /^ok /);
  const none = spawnSync(process.execPath, [path.join(repo, 'scripts', 'check-pack.js'), '--all', path.join(tmp, 'empty')], { encoding: 'utf8' });
  assert.strictEqual(none.status, 0);
});
