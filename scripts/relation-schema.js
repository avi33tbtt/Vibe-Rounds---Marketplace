'use strict';
// Encyclopedia chunk 3.1 (ENCYCLOPEDIA_PLAN.md section 5, decision D6, docs/CONNECTOME_SLICES.md in the EMR repo). Pure, no dependencies.
//   validateRelationSet(object) -> { ok, errors: ["path: what is wrong"] }
// A relation set (type `relation-set`) holds authored relations between encyclopedia things. This file checks the shape of one set only;
// dangling references and cycles across sets are chunk 3.3. Relations are written and reviewed here and nowhere else.
// Run:  node scripts/relation-schema.js <relation-set.json> [...]

const fs = require('fs');

const FORMAT = 'vibe-encyclopedia-relation-set/1';
const TYPE = 'relation-set';
const STATUSES = ['draft', 'reviewed', 'published', 'deprecated'];
// relationType -> allowed kinds of the two ends. coOccursWith is derived and not in v1 (D6); co-occurrence never creates a relation.
const TYPES = {
  requires:   { from: ['element', 'pathway', 'rule', 'analytics-spec'], to: ['element'] },
  signals:    { from: ['element', 'group'], to: ['pathway', 'element'] },
  memberOf:   { from: ['element'], to: ['group'] },
  measuredBy: { from: ['element'], to: ['form', 'fhir-path'] },
  involves:   { from: ['pathway'], to: ['pathway'] },
};
const KINDS = ['element', 'group', 'pathway', 'form', 'rule', 'analytics-spec', 'fhir-path'];
const ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
const REL_ID = /^[a-z][a-z0-9-]*$/;
const VERSION = /^\d+\.\d+\.\d+$/;

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = v => typeof v === 'string' && v.trim() !== '' && v.length <= 1000;

function validateRelationSet(set) {
  const errors = [];
  const bad = (at, m) => { errors.push(`${at}: ${m}`); };
  const fields = (o, at, required, optional = []) => {
    if (!isObj(o)) { bad(at, 'must be an object'); return false; }
    for (const k of required) if (!(k in o)) bad(`${at}.${k}`, 'is required');
    for (const k of Object.keys(o)) if (!required.includes(k) && !optional.includes(k)) bad(`${at}.${k}`, 'is not a field of this schema');
    return true;
  };
  const text = (v, at) => { if (!isText(v)) bad(at, 'must be non-empty text'); };
  const oneOf = (v, list, at) => { if (!list.includes(v)) bad(at, `must be one of: ${list.join(', ')}`); };

  if (!fields(set, 'set', ['format', 'type', 'id', 'version', 'name', 'status', 'governance', 'relations'])) return { ok: false, errors };
  if (set.format !== FORMAT) bad('set.format', `must be "${FORMAT}"`);
  if (set.type !== TYPE) bad('set.type', `must be "${TYPE}"`);
  if (typeof set.id !== 'string' || !ID.test(set.id) || /\d{5,}/.test(set.id)) bad('set.id', 'must be lower-case words with hyphens and dots, named for what it relates, and carry no terminology code');
  if (typeof set.version !== 'string' || !VERSION.test(set.version)) bad('set.version', 'must be MAJOR.MINOR.PATCH');
  text(set.name, 'set.name');
  oneOf(set.status, STATUSES, 'set.status');

  const g = set.governance;
  if (fields(g, 'set.governance', ['provenance', 'license'], ['reviewer'])) {
    text(g.provenance, 'set.governance.provenance');
    text(g.license, 'set.governance.license');
    if (set.status === 'draft' && 'reviewer' in g) bad('set.governance.reviewer', 'a draft has no reviewer');
    if (['reviewed', 'published'].includes(set.status) && !isText(g.reviewer)) bad('set.governance.reviewer', 'a reviewed or published set names its reviewer');
  }

  const end = (e, at, kinds, other) => {
    if (!fields(e, at, ['kind', 'id'], ['version'])) return null;
    oneOf(e.kind, kinds, `${at}.kind`);
    if (e.kind === 'fhir-path') text(e.id, `${at}.id`);
    else if (typeof e.id !== 'string' || !ID.test(e.id)) bad(`${at}.id`, 'must be the id of an encyclopedia thing (lower-case words, hyphens and dots)');
    if ('version' in e && (typeof e.version !== 'string' || !VERSION.test(e.version))) bad(`${at}.version`, 'must be an exact version');
    return `${e.kind}|${e.id}`;
  };

  if (!Array.isArray(set.relations) || !set.relations.length) { bad('set.relations', 'must be a non-empty list'); return { ok: errors.length === 0, errors }; }
  const seen = new Set();
  set.relations.forEach((r, i) => {
    const at = `set.relations[${i}]`;
    if (!fields(r, at, ['id', 'relationType', 'from', 'to', 'rationale', 'source', 'reviewStatus', 'version'], ['reviewer', 'evidence'])) return;
    if (typeof r.id !== 'string' || !REL_ID.test(r.id)) bad(`${at}.id`, 'must be lower-case words with hyphens, stable within the set');
    else if (seen.has(r.id)) bad(`${at}.id`, 'is used twice in this set');
    else seen.add(r.id);
    if (r.relationType === 'coOccursWith') bad(`${at}.relationType`, 'coOccursWith is derived and not in v1 (D6)');
    else oneOf(r.relationType, Object.keys(TYPES), `${at}.relationType`);
    const t = TYPES[r.relationType];
    const f = end(r.from, `${at}.from`, t ? t.from : KINDS);
    const to = end(r.to, `${at}.to`, t ? t.to : KINDS);
    if (f && f === to) bad(`${at}.to`, 'a thing cannot be related to itself');
    text(r.rationale, `${at}.rationale`);
    if (r.source === 'derived') bad(`${at}.source`, 'derived relations are not in v1 (D6); relations are authored');
    else oneOf(r.source, ['authored'], `${at}.source`);
    if (typeof r.version !== 'string' || !VERSION.test(r.version)) bad(`${at}.version`, 'must be MAJOR.MINOR.PATCH');
    oneOf(r.reviewStatus, ['draft', 'reviewed'], `${at}.reviewStatus`);
    if (r.reviewStatus === 'reviewed') {
      if (!isText(r.reviewer)) bad(`${at}.reviewer`, 'a reviewed relation names its reviewer');
      if (!isText(r.evidence)) bad(`${at}.evidence`, 'a reviewed relation gives its evidence');
    } else {
      if ('reviewer' in r) bad(`${at}.reviewer`, 'a draft relation has no reviewer');
      if ('evidence' in r) text(r.evidence, `${at}.evidence`);
    }
    if (['draft'].includes(set.status) && r.reviewStatus === 'reviewed') bad(`${at}.reviewStatus`, 'a draft set cannot hold a reviewed relation');
  });
  return { ok: errors.length === 0, errors };
}

module.exports = { FORMAT, TYPE, TYPES, validateRelationSet };

if (require.main === module) {
  const files = process.argv.slice(2);
  if (!files.length) { console.error('Usage: node scripts/relation-schema.js <relation-set.json> [...]'); process.exit(2); }
  let failed = 0;
  for (const file of files) {
    let result;
    try { result = validateRelationSet(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch (e) { result = { ok: false, errors: [e.message] }; }
    console.log(`${result.ok ? 'ok  ' : 'FAIL'} ${file}`);
    for (const e of result.errors) console.log(`     ${e}`);
    if (!result.ok) failed++;
  }
  process.exit(failed ? 1 : 0);
}
