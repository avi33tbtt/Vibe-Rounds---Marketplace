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
  signals:    { from: ['element', 'group'], to: ['pathway', 'element', 'analytics-spec', 'module'] },   // S5.12c: an element may signal a Case analytic; S5.12d1: or a Cohort disease module
  memberOf:   { from: ['element'], to: ['group'] },
  measuredBy: { from: ['element'], to: ['form', 'fhir-path'] },
  involves:   { from: ['pathway'], to: ['pathway'] },
};
const KINDS = ['element', 'group', 'pathway', 'form', 'rule', 'analytics-spec', 'module', 'fhir-path'];
const ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
const REL_ID = /^[a-z][a-z0-9-]*$/;
const VERSION = /^\d+\.\d+\.\d+$/;

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = v => typeof v === 'string' && v.trim() !== '' && v.length <= 1000;

// S5.09b: an optional `when` on a `signals` relation: the extra conditions under which the signal applies (VCF's closed `when` grammar, restated here and
// pinned by test/relation-when.test.js; no cross-repo import). DATA, never code: combinators all, any, not; leaves recency, form-completed and value
// (S20.04b: a LOINC result compared with a limit in a stated unit; the unit is also checked against the element's unit by check-relations.js).
// The condition that makes the signal start (the trigger code) is the anchor code of the `from` element, so it is not repeated here.
const WHEN_SYSTEMS = ['http://snomed.info/sct', 'http://loinc.org', 'http://www.nlm.nih.gov/research/umls/rxnorm'];
const WHEN_CMP = ['lt', 'lte', 'gt', 'gte', 'eq', 'ne'];
const WHEN_LIMITS = { depth: 4, nodes: 20, children: 10, days: 3650 };
function checkWhen(x, at, bad, depth = 1, counter = { n: 0 }) {
  if (++counter.n === WHEN_LIMITS.nodes + 1) bad(at, `a condition may have at most ${WHEN_LIMITS.nodes} parts`);
  if (!isObj(x)) return bad(at, 'a condition must be an object (structured data, not text or code)');
  if (depth > WHEN_LIMITS.depth) return bad(at, `conditions may nest at most ${WHEN_LIMITS.depth} levels`);
  const keys = Object.keys(x);
  const days = (v, k) => { if (!Number.isInteger(v) || v < 1 || v > WHEN_LIMITS.days) bad(`${at}.${k}`, `must be a whole number of days, 1 to ${WHEN_LIMITS.days}`); };
  const only = (allowed) => { for (const k of keys) if (!allowed.includes(k)) bad(`${at}.${k}`, 'is not allowed here'); for (const k of allowed) if (!(k in x)) bad(`${at}.${k}`, 'is required'); };
  if ('op' in x) {
    if (x.op === 'recency') {
      only(['op', 'concept', 'state', 'days']);
      const m = typeof x.concept === 'string' && x.concept.split('|');
      if (!m || m.length !== 2 || !WHEN_SYSTEMS.includes(m[0]) || !/^[^\s|]{1,64}$/.test(m[1])) bad(`${at}.concept`, 'must be "<SNOMED CT, LOINC or RxNorm system URI>|<code>"');
      if (!['within', 'older-than'].includes(x.state)) bad(`${at}.state`, 'must be within or older-than');
      days(x.days, 'days');
    } else if (x.op === 'form-completed') {
      only(['op', 'formId', 'withinDays']);
      if (typeof x.formId !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(x.formId)) bad(`${at}.formId`, 'must be a form id (lower-case words and hyphens)');
      days(x.withinDays, 'withinDays');
    } else if (x.op === 'value') {
      only(['op', 'concept', 'cmp', 'value', 'unit']);
      const m = typeof x.concept === 'string' && x.concept.split('|');
      if (!m || m.length !== 2 || m[0] !== 'http://loinc.org' || !/^[^\s|]{1,64}$/.test(m[1])) bad(`${at}.concept`, 'must be "http://loinc.org|<code>"');
      if (!WHEN_CMP.includes(x.cmp)) bad(`${at}.cmp`, `must be one of: ${WHEN_CMP.join(', ')}`);
      if (!Number.isFinite(x.value) || Math.abs(x.value) > 1e9) bad(`${at}.value`, 'must be a number from -1000000000 to 1000000000');
      if (typeof x.unit !== 'string' || !x.unit.trim() || x.unit.length > 40) bad(`${at}.unit`, 'must be a unit of 1 to 40 characters');
    } else bad(`${at}.op`, 'must be recency, form-completed or value');
    return;
  }
  const comb = ['all', 'any', 'not'].filter(k => k in x);
  if (keys.length !== 1 || comb.length !== 1) return bad(at, 'a condition has either "op" (recency, form-completed, value) or exactly one of: all, any, not');
  if (comb[0] === 'not') return checkWhen(x.not, `${at}.not`, bad, depth + 1, counter);
  const list = x[comb[0]];
  if (!Array.isArray(list) || !list.length || list.length > WHEN_LIMITS.children) return bad(`${at}.${comb[0]}`, `must be a list of 1 to ${WHEN_LIMITS.children} conditions`);
  list.forEach((c, i) => checkWhen(c, `${at}.${comb[0]}[${i}]`, bad, depth + 1, counter));
}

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
    if (!fields(r, at, ['id', 'relationType', 'from', 'to', 'rationale', 'source', 'reviewStatus', 'version'], ['reviewer', 'evidence', 'when'])) return;
    if (typeof r.id !== 'string' || !REL_ID.test(r.id)) bad(`${at}.id`, 'must be lower-case words with hyphens, stable within the set');
    else if (seen.has(r.id)) bad(`${at}.id`, 'is used twice in this set');
    else seen.add(r.id);
    if (r.relationType === 'coOccursWith') bad(`${at}.relationType`, 'coOccursWith is derived and not in v1 (D6)');
    else oneOf(r.relationType, Object.keys(TYPES), `${at}.relationType`);
    const t = TYPES[r.relationType];
    const f = end(r.from, `${at}.from`, t ? t.from : KINDS);
    const to = end(r.to, `${at}.to`, t ? t.to : KINDS);
    if (f && f === to) bad(`${at}.to`, 'a thing cannot be related to itself');
    if ('when' in r) { if (r.relationType !== 'signals') bad(`${at}.when`, 'only a signals relation has a when condition'); else checkWhen(r.when, `${at}.when`, bad); }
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

module.exports = { FORMAT, TYPE, TYPES, validateRelationSet, WHEN_LIMITS };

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
