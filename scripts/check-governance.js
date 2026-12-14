#!/usr/bin/env node
'use strict';
// Encyclopedia chunk 4.6: review status, provenance and license across ALL artifact types. PROTOTYPE. Synthetic data only. Not for clinical use.
// Each type already checks its own governance block; this reads every file the index lists and applies ONE rule set, so the types cannot drift apart:
//   error  governance   no governance block, or provenance or license is missing or empty text (license may be an object with a `note`, as terminology records)
//   error  status       status is not draft, reviewed, published or deprecated
//   error  reviewer     reviewed or published without a named reviewer; or a draft with a reviewer
//   error  review-record S25.04: reviewed, published or endorsed needs governance.reviewer { name, role } (plain text is no longer enough), governance.reviewedOn (a date, not in the future) and governance.scope; a draft carries none of reviewedOn, scope, endorsedBy
//   error  v2           S25.02: an optional v2 field is malformed, or an ai-draft is above draft (D-25d); error endorsed: endorsed without endorsedBy
//   error  index        the index entry's status, id, type or version differs from the file
//   error  file         the file is missing or is not JSON
//   error  review-state governance.reviewStatus (types that have it) says reviewed while status is draft, or the other way round
//   warning unreviewed  a relation or crosswalk inside a reviewed artifact is still draft
// Nothing is marked reviewed here: this only reports. `checkGovernance(entries, readFile)` -> { errors, warnings, summary }
//   node scripts/check-governance.js [--json] [--strict]     exit 1 on an error (with --strict, on a warning too)
const fs = require('fs');
const path = require('path');
const { validateReviewer, validateEndorsedBy, validateCoReviewers, validateV2Fields, loadPolicy, policyActive, clinicianCount } = require('./package-v2-schema');   // S25.02: one schema, reviewer may be text or { name, role }

const STATUS = ['draft', 'reviewed', 'endorsed', 'published', 'deprecated'];
const isText = v => typeof v === 'string' && v.trim().length > 0;
// the license sits in governance.license, or (terminology records) in the top-level license.note
const licenseOf = d => (d.governance && d.governance.license !== undefined ? d.governance.license : d.license && d.license.note);
const reviewedLike = s => s === 'reviewed' || s === 'published' || s === 'endorsed';

function checkGovernance(entries, readFile, { now = new Date(), policy = loadPolicy() } = {}) {
  const today = now.toISOString().slice(0, 10);
  const errors = [], warnings = [], summary = {};
  for (const e of Array.isArray(entries) ? entries : []) {
    const at = `${e.id}@${e.version}`;
    const err = (rule, message) => errors.push({ rule, at, message });
    let doc;
    try { doc = JSON.parse(readFile(e.path)); } catch (x) { err('file', `cannot read ${e.path}: ${x.message}`); continue; }
    if (doc.id !== e.id || doc.type !== e.type || doc.version !== e.version) err('index', 'the file id, type or version differs from the index entry');
    if (doc.status !== e.status) err('index', `the index says ${e.status}, the file says ${doc.status}`);
    if (!STATUS.includes(doc.status)) err('status', `status ${JSON.stringify(doc.status)} is not one of ${STATUS.join(', ')}`);
    const g = doc.governance;
    if (!g || typeof g !== 'object') { err('governance', 'no governance block'); continue; }
    if (!isText(g.provenance)) err('governance', 'provenance is missing or empty');
    if (!isText(licenseOf(doc))) err('governance', 'license is missing or empty');
    if (reviewedLike(doc.status) && (g.reviewer === undefined || validateReviewer(g.reviewer).length)) err('reviewer', `is ${doc.status} but names no reviewer (text, or name and role)`);
    if (reviewedLike(doc.status)) {
      const r = g.reviewer;
      if (r !== undefined && (typeof r !== 'object' || r === null || Array.isArray(r) || validateReviewer(r).length)) err('review-record', 'the reviewer must be { name, role } (name and role, not plain text)');
      if (!(typeof g.reviewedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(g.reviewedOn) && !Number.isNaN(Date.parse(g.reviewedOn)))) err('review-record', 'reviewedOn is missing or not a date YYYY-MM-DD');
      else if (g.reviewedOn > today) err('review-record', 'reviewedOn is in the future');
      if (!isText(g.scope)) err('review-record', 'scope (what was reviewed) is missing or empty');
    }
    if (doc.status === 'draft') for (const k of ['reviewedOn', 'scope', 'endorsedBy']) if (g[k] !== undefined) err('review-record', `is a draft but has ${k}`);
    if (doc.status === 'endorsed') for (const m of (g.endorsedBy === undefined ? ['endorsedBy: is required for endorsed'] : validateEndorsedBy(g.endorsedBy))) err('endorsed', m);
    // a terminology record's own `publisher` names the code-system owner, not the package publisher (released files cannot change), so it is left out
    for (const m of validateV2Fields(doc.type === 'terminology-reference' ? { ...doc, publisher: undefined } : doc, { policy })) err('v2', m);
    if (g.coReviewers !== undefined) for (const m of validateCoReviewers(g.coReviewers)) err('review-record', m);
    // D-25d: with an active policy, an ai-draft above draft needs enough distinct named reviewers in a clinician role
    if (doc.origin === 'ai-draft' && reviewedLike(doc.status) && policyActive(policy) && clinicianCount(g, policy) < policy.clinicalReviewersRequired) err('review-record', `an ai-draft above draft needs ${policy.clinicalReviewersRequired} named reviewer(s) in a clinician role (${policy.clinicianRoles.join(', ')}); has ${clinicianCount(g, policy)}`);
    if (doc.status === 'draft' && g.reviewer !== undefined) err('reviewer', 'is a draft but has a reviewer');
    if (g.reviewStatus !== undefined && (g.reviewStatus === 'reviewed') !== reviewedLike(doc.status)) err('review-state', `governance.reviewStatus is ${g.reviewStatus} but status is ${doc.status}`);
    if (reviewedLike(doc.status)) {
      const inner = [...(doc.relations || []), ...(doc.crosswalks || [])].filter(x => x.reviewStatus === 'draft').length;
      if (inner) warnings.push({ rule: 'unreviewed', at, message: `${inner} relation(s) or crosswalk(s) inside are still draft` });
    }
    const s = summary[e.type] = summary[e.type] || {};
    s[doc.status] = (s[doc.status] || 0) + 1;
  }
  return { errors, warnings, summary };
}

module.exports = { checkGovernance, STATUS };

if (require.main === module) {
  const args = process.argv.slice(2);
  const root = path.join(__dirname, '..');
  const idx = JSON.parse(fs.readFileSync(path.join(root, 'encyclopedia', 'index.json'), 'utf8'));
  const r = checkGovernance(idx.entries, p => fs.readFileSync(path.join(root, p), 'utf8'));
  if (args.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    for (const [lvl, list] of [['ERROR', r.errors], ['WARNING', r.warnings]]) for (const x of list) console.log(`${lvl} ${x.rule} ${x.at}: ${x.message}`);
    for (const [t, c] of Object.entries(r.summary)) console.log(`  ${t}: ${Object.entries(c).map(([k, v]) => `${v} ${k}`).join(', ')}`);
    { const pol = loadPolicy(); console.log(policyActive(pol) ? `governance policy: ${pol.clinicalReviewersRequired} clinician reviewer(s) required (${pol.clinicianRoles.join(', ')})` : 'governance policy: 0 = unclear; an ai-draft stays draft until governance is planned'); }
    console.log(`governance: ${idx.entries.length} artifacts, ${r.errors.length} errors, ${r.warnings.length} warnings`);
  }
  if (r.errors.length || (args.includes('--strict') && r.warnings.length)) process.exit(1);
}
