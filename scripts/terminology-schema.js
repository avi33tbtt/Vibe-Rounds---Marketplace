'use strict';
// Encyclopedia chunk 2.1 (ENCYCLOPEDIA_PLAN.md section 9, docs/CONVENTIONS.md): terminology reference records. Pure, no dependencies.
//   validateTerminology(object) -> { ok, errors: ["path: what is wrong"] }
// A record DESCRIBES a code system (name, URI, version, licence note). It never holds the system's content: no code lists, no displays
// (`license.redistributed` must be false). Roles follow D3 and V-024: SNOMED CT, LOINC and RxNorm are `anchor` systems; ICD-10 is `crosswalk-only`.
// A `release` of null means "no real release loaded yet" (demo subsets only, S0.10); it is never filled in on the owner's behalf.
// Run:  node scripts/terminology-schema.js <record.json> [...]
// PROTOTYPE. Synthetic data only. Not for clinical use. Licence notes are plain summaries, not legal advice.

const fs = require('fs');

const FORMAT = 'vibe-encyclopedia-terminology/1';
const TYPE = 'terminology-reference';
const ROLES = ['anchor', 'crosswalk-only'];
const STATUSES = ['draft', 'reviewed', 'published', 'deprecated'];
const REVIEW = ['draft', 'reviewed'];
const URI = /^(https?:\/\/|urn:)\S{1,200}$/;
const ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = v => typeof v === 'string' && v.trim() !== '' && v.length <= 1000;

function validateTerminology(r) {
  const errors = [];
  const bad = (at, m) => { errors.push(`${at}: ${m}`); };
  const fields = (o, at, required, optional = []) => {
    if (!isObj(o)) { bad(at, 'must be an object'); return false; }
    for (const k of required) if (!(k in o)) bad(`${at}.${k}`, 'is required');
    for (const k of Object.keys(o)) if (!required.includes(k) && !optional.includes(k)) bad(`${at}.${k}`, 'is not a field of this schema');
    return true;
  };
  const text = (v, at) => { if (!isText(v)) bad(at, 'must be non-empty text'); };
  if (!fields(r, 'record', ['format', 'type', 'id', 'version', 'status', 'name', 'system', 'role', 'publisher', 'release', 'license', 'governance'], ['sourceUrl', 'usedFor'])) return { ok: false, errors };
  if (r.format !== FORMAT) bad('record.format', `must be "${FORMAT}"`);
  if (r.type !== TYPE) bad('record.type', `must be "${TYPE}"`);
  if (typeof r.id !== 'string' || !ID.test(r.id)) bad('record.id', 'must match the id pattern in docs/CONVENTIONS.md section 2');
  if (typeof r.version !== 'string' || !VERSION.test(r.version)) bad('record.version', 'must be MAJOR.MINOR.PATCH');
  if (!STATUSES.includes(r.status)) bad('record.status', `must be one of: ${STATUSES.join(', ')}`);
  text(r.name, 'record.name'); text(r.publisher, 'record.publisher');
  if (typeof r.system !== 'string' || !URI.test(r.system)) bad('record.system', 'must be the code system URI');
  if (!ROLES.includes(r.role)) bad('record.role', `must be one of: ${ROLES.join(', ')}`);
  if (r.sourceUrl !== undefined && (typeof r.sourceUrl !== 'string' || !URI.test(r.sourceUrl))) bad('record.sourceUrl', 'must be a URL');
  if (r.usedFor !== undefined) text(r.usedFor, 'record.usedFor');
  if (r.release !== null) {
    if (fields(r.release, 'record.release', ['version'], ['date'])) { text(r.release.version, 'record.release.version'); if (r.release.date !== undefined) text(r.release.date, 'record.release.date'); }
  }
  if (fields(r.license, 'record.license', ['redistributed', 'note'])) {
    if (r.license.redistributed !== false) bad('record.license.redistributed', 'must be false: a record describes a code system and never holds its content');
    text(r.license.note, 'record.license.note');
  }
  if (fields(r.governance, 'record.governance', ['reviewStatus', 'provenance'], ['reviewer'])) {
    if (!REVIEW.includes(r.governance.reviewStatus)) bad('record.governance.reviewStatus', `must be one of: ${REVIEW.join(', ')}`);
    text(r.governance.provenance, 'record.governance.provenance');
    if (r.governance.reviewStatus === 'reviewed') text(r.governance.reviewer, 'record.governance.reviewer');
    else if (r.governance.reviewer !== undefined) bad('record.governance.reviewer', 'only a reviewed record has a reviewer');
  }
  if (r.status === 'reviewed' && !(r.governance && r.governance.reviewStatus === 'reviewed')) bad('record.status', 'a reviewed status needs governance.reviewStatus "reviewed"');
  return { ok: errors.length === 0, errors };
}

module.exports = { validateTerminology, FORMAT, TYPE };

if (require.main === module) {
  let failed = 0;
  for (const f of process.argv.slice(2)) {
    const r = validateTerminology(JSON.parse(fs.readFileSync(f, 'utf8')));
    if (!r.ok) { failed++; for (const e of r.errors) console.error(`${f}: ${e}`); } else console.log(`${f}: ok`);
  }
  process.exit(failed ? 1 : 0);
}
