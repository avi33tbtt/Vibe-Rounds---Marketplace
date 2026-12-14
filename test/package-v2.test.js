'use strict';
// S25.02 (W73): package format v2, one schema, old items still read. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const v2 = require('../scripts/package-v2-schema');
const { validateInstallList } = require('../scripts/install-list-schema');
const { checkGovernance } = require('../scripts/check-governance');

const root = path.join(__dirname, '..');
const readJson = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const rule = () => ({ id: 'ckd.egfr-alert', type: 'clinical-rule', version: '0.1.0', status: 'draft', origin: 'ai-draft', publisher: 'vibe-rounds',
  governance: { provenance: 'written by Claude', license: 'CC0' }, runtime: { requires: ['rule-eval'] }, safety: { permissionClass: 'alert' },
  testCases: [{ name: 'egfr 25 raises the alert' }], humanReview: { required: true }, interop: { fhirResources: ['Observation'] } });

test('the module selftest passes', () => {
  const r = spawnSync(process.execPath, [path.join(root, 'scripts/package-v2-schema.js'), '--selftest'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
});

test('every format string is unchanged and the live lists still pass (old items read)', () => {
  assert.strictEqual(readJson('install-list.json').format, 'vibe-market-install-list/1');
  assert.strictEqual(readJson('encyclopedia/index.json').format, 'vibe-encyclopedia/1');
  assert.deepStrictEqual(validateInstallList(readJson('install-list.json')), { ok: true, errors: [] });
  assert.strictEqual(readJson('install-list.json').schemaRev, undefined);   // emitted at publish with a publisher, not here
});

test('a v2 install list (schemaRev 2, optional fields) passes; each wrong value fails', () => {
  const l = readJson('install-list.json');
  l.schemaRev = 2;
  Object.assign(l.entries[0], { publisher: 'vibe-rounds', origin: 'human', companions: [{ type: 'form', id: 'a.b', version: '0.1.0', checksum: 'sha256:' + 'a'.repeat(64) }], compatibleApps: [{ app: 'emr', min: '0.1.0' }] });
  assert.deepStrictEqual(validateInstallList(l), { ok: true, errors: [] });
  const bad = f => { const x = JSON.parse(JSON.stringify(l)); f(x); const r = validateInstallList(x); assert.strictEqual(r.ok, false); return r.errors.join(' | '); };
  assert.match(bad(x => { x.schemaRev = 1; }), /schemaRev/);
  assert.match(bad(x => { x.entries[0].publisher = 'vibe/rounds'; }), /publisher/);
  assert.match(bad(x => { x.entries[0].origin = 'robot'; }), /origin/);
  assert.match(bad(x => { x.entries[0].companions[0].type = 'zip'; }), /companions/);
  assert.match(bad(x => { x.entries[0].status = 'reviewed'; x.entries[0].origin = 'ai-draft'; }), /ai-draft/);
});

test('the three new types validate with their blocks; a missing or wrong block fails', () => {
  for (const type of v2.NEW_TYPES) assert.deepStrictEqual(v2.validatePackageV2({ ...rule(), type }), { ok: true, errors: [] });
  const bad = f => { const x = rule(); f(x); const r = v2.validatePackageV2(x); assert.strictEqual(r.ok, false); return r.errors.join(' | '); };
  assert.match(bad(x => { delete x.runtime; }), /runtime/);
  assert.match(bad(x => { delete x.safety; }), /safety/);
  assert.match(bad(x => { x.safety.permissionClass = 'admin'; }), /permissionClass/);
  assert.match(bad(x => { x.runtime.requires = ['teleport']; }), /not defined/);
  assert.match(bad(x => { x.humanReview.reviewer = { name: 'Dr A' }; }), /role/);
  assert.match(bad(x => { x.humanReview.required = 'yes'; }), /required/);
});

test('the permission ladder: default deny above alert', () => {
  assert.deepStrictEqual(v2.PERMISSION_CLASSES, ['read', 'evaluate', 'alert', 'task', 'patient-message', 'record-write', 'order']);
  for (const c of ['read', 'evaluate', 'alert']) assert.ok(v2.classAtMost(c));
  for (const c of ['task', 'patient-message', 'record-write', 'order', 'nonsense']) assert.ok(!v2.classAtMost(c));
});

test('governance: a { name, role } reviewer with date and scope passes; plain text no longer does (S25.04); endorsed needs endorsedBy; ai-draft cannot be reviewed', () => {
  const e = (status) => ({ id: 'a.x', type: 'form', version: '0.1.0', status, path: 'p.json' });
  const REC = { reviewer: { name: 'Dr A', role: 'nephrologist' }, reviewedOn: '2026-01-01', scope: 'whole item' };
  const d = (status, g, extra = {}) => ({ id: 'a.x', type: 'form', version: '0.1.0', status, governance: { provenance: 'x', license: 'y', ...g }, ...extra });
  const run = (doc, status) => checkGovernance([e(status)], () => JSON.stringify(doc));
  const rules = r => r.errors.map(x => x.rule).sort();
  assert.deepStrictEqual(rules(run(d('reviewed', REC), 'reviewed')), []);
  assert.deepStrictEqual(rules(run(d('reviewed', { ...REC, reviewer: 'Dr A' }), 'reviewed')), ['review-record']);
  assert.deepStrictEqual(rules(run(d('reviewed', { ...REC, reviewer: { name: 'Dr A' } }), 'reviewed')), ['review-record', 'reviewer']);
  assert.deepStrictEqual(rules(run(d('endorsed', REC), 'endorsed')), ['endorsed']);
  assert.deepStrictEqual(rules(run(d('endorsed', { ...REC, endorsedBy: [{ name: 'B', body: 'Society' }] }), 'endorsed')), []);
  assert.deepStrictEqual(rules(run(d('reviewed', REC, { origin: 'ai-draft' }), 'reviewed')), ['v2']);
  assert.deepStrictEqual(rules(run(d('draft', {}, { origin: 'ai-draft', publisher: 'vibe-rounds' }), 'draft')), []);
});

test('levels: published reads as reviewed; a technical check never raises a level', () => {
  assert.strictEqual(v2.levelOf('published'), 'reviewed');
  assert.strictEqual(v2.levelOf('draft'), 'draft');
  assert.strictEqual(v2.levelOf('endorsed'), 'endorsed');
  const x = { ...rule(), technicalCheck: { tool: 'check-pack', version: '1', result: 'passed', at: '2026-12-14' } };
  assert.deepStrictEqual(v2.validatePackageV2(x), { ok: true, errors: [] });
  assert.strictEqual(v2.levelOf(x.status), 'draft');
});

test('a terminology record keeps its own `publisher` (the code-system owner) and is not read as a package publisher', () => {
  const t = readJson('encyclopedia/terminology-reference/terminology.loinc/0.1.0.json');
  assert.ok(typeof t.publisher === 'string' && !/^[a-z0-9][a-z0-9-]{1,31}$/.test(t.publisher));
  const r = checkGovernance([{ id: t.id, type: t.type, version: t.version, status: t.status, path: 'x' }], () => JSON.stringify(t));
  assert.deepStrictEqual(r.errors, []);
});

test('S25.03: two publishers may offer the same kind, id and version; a clash inside one publisher is refused', () => {
  const l = readJson('install-list.json');
  const base = l.entries[0];
  const two = { ...l, entries: [{ ...base, publisher: 'lab-a' }, { ...base, publisher: 'lab-b' }, { ...base }] };
  assert.deepStrictEqual(validateInstallList(two), { ok: true, errors: [] });
  const same = { ...l, entries: [{ ...base, publisher: 'lab-a' }, { ...base, publisher: 'lab-a' }] };
  const r = validateInstallList(same);
  assert.strictEqual(r.ok, false);
  assert.match(r.errors.join(' | '), /duplicate.*lab-a/);
  const none = { ...l, entries: [{ ...base }, { ...base }] };
  assert.strictEqual(validateInstallList(none).ok, false);   // two without a publisher are one publisher (unknown)
});

// D-25d with a governance policy: 0 = unclear, an ai-draft stays draft until governance is planned.
const POL1 = { clinicalReviewersRequired: 1, clinicianRoles: ['nephrologist', 'physician'] };
const POL2 = { clinicalReviewersRequired: 2, clinicianRoles: ['nephrologist', 'physician'] };
const aiDoc = (g, status = 'reviewed') => ({ id: 'a.x', type: 'form', version: '0.1.0', status, origin: 'ai-draft', governance: { provenance: 'x', license: 'y', ...g } });
const REC1 = { reviewer: { name: 'Dr A', role: 'Nephrologist' }, reviewedOn: '2026-01-01', scope: 'whole item' };
const govRules = (doc, policy) => checkGovernance([{ id: 'a.x', type: 'form', version: '0.1.0', status: doc.status, path: 'p.json' }], () => JSON.stringify(doc), { policy }).errors.map(x => x.rule).sort();

test('the real governance policy is 0 (unclear) and valid; a missing or broken file also means 0', () => {
  const real = readJson('governance-policy.json');
  assert.deepStrictEqual(v2.validatePolicy(real), []);
  assert.strictEqual(real.clinicalReviewersRequired, 0);
  assert.strictEqual(v2.policyActive(real), false);
  assert.deepStrictEqual(v2.loadPolicy(path.join(root, 'no-such-file.json')), v2.ZERO_POLICY);
  assert.strictEqual(v2.policyActive(v2.loadPolicy(path.join(root, 'governance-policy.json'))), false);
});

test('a policy needs a number and the roles that count: 1 or more with no roles is invalid and counts as 0', () => {
  const p = (x) => v2.validatePolicy({ format: 'vibe-market-governance/1', ...x });
  assert.deepStrictEqual(p(POL1), []);
  assert.match(p({ clinicalReviewersRequired: 1, clinicianRoles: [] }).join(' | '), /roles/);
  assert.match(p({ clinicalReviewersRequired: -1, clinicianRoles: [] }).join(' | '), /whole number/);
  assert.match(p({ clinicalReviewersRequired: 1.5, clinicianRoles: ['a'] }).join(' | '), /whole number/);
  assert.match(p({ clinicalReviewersRequired: 1, clinicianRoles: ['a', 'A'] }).join(' | '), /distinct/);
  assert.strictEqual(v2.policyActive({ clinicalReviewersRequired: 1, clinicianRoles: [] }), false);
  assert.strictEqual(v2.policyActive(POL1), true);
});

test('policy 0: an ai-draft above draft is refused even with a full review record; at draft it is fine', () => {
  assert.deepStrictEqual(govRules(aiDoc(REC1), v2.ZERO_POLICY), ['v2']);
  assert.deepStrictEqual(govRules(aiDoc({}, 'draft'), v2.ZERO_POLICY), []);
});

test('active policy: enough named reviewers in a clinician role let an ai-draft go above draft; too few, a non-clinician role or the same person twice do not', () => {
  assert.deepStrictEqual(govRules(aiDoc(REC1), POL1), []);
  assert.deepStrictEqual(govRules(aiDoc({ ...REC1, reviewer: { name: 'Mr B', role: 'administrator' } }), POL1), ['review-record']);
  assert.deepStrictEqual(govRules(aiDoc(REC1), POL2), ['review-record']);                                                    // one of two
  assert.deepStrictEqual(govRules(aiDoc({ ...REC1, coReviewers: [{ name: 'dr a', role: 'Physician' }] }), POL2), ['review-record']);   // the same person twice
  assert.deepStrictEqual(govRules(aiDoc({ ...REC1, coReviewers: [{ name: 'Dr C', role: 'Physician' }] }), POL2), []);
  assert.deepStrictEqual(govRules(aiDoc({ ...REC1, coReviewers: [{ name: 'Dr C' }] }), POL2), ['review-record', 'review-record']);   // malformed (no role), and so it does not count either
  assert.deepStrictEqual(govRules(aiDoc({ ...REC1, reviewer: undefined }), POL1), ['review-record', 'reviewer']);               // no reviewer at all: no named reviewer, and none counts
});

test('an install-list entry with origin ai-draft above draft follows the same policy', () => {
  const l = readJson('install-list.json');
  const e = { ...l.entries[0], origin: 'ai-draft', status: 'reviewed' };
  assert.strictEqual(validateInstallList({ ...l, entries: [e] }).ok, false);   // the real policy is 0
  assert.deepStrictEqual(v2.validateV2Fields(e, { policy: POL1 }), []);
  assert.strictEqual(v2.validateV2Fields(e, { policy: v2.ZERO_POLICY }).length, 1);
});
