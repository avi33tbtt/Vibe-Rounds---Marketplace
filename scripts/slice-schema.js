'use strict';
// S7.11a: shape of a connectome slice file. PROTOTYPE. Synthetic data only. Not for clinical use.
//   validateSlice(object) -> { ok, errors }     shape of the slice alone; no other file is read here
// A slice is the part of the connectome that touches ONE package (a pathway, a chart): the things it names (nodes), the relations around it (edges, the same
// fields as a relation in a relation set), and what data it needs and at what rhythm (requirements). It holds knowledge only, never patient data: every field
// is closed, ids are encyclopedia ids, text is short. It is published beside the package (install list `slicePath`) and its checksum is the install list's
// checksum of that file. An app merges the slices of its installed modules only. Draft edges stay draft and show only in demo mode (V-004, V-013).
// Pure, no dependencies, no network. Run: node scripts/slice-schema.js <file.json> [...]   |   node scripts/slice-schema.js --selftest
const fs = require('fs');
const { validateRelationSet } = require('./relation-schema');

const FORMAT = 'vibe-connectome-slice/1';
const TYPE = 'connectome-slice';
const STATUSES = ['draft', 'reviewed', 'published', 'deprecated'];
const PACKAGE_KINDS = ['pathway', 'analytics-spec'];
const NODE_KINDS = ['element', 'group', 'pathway', 'form', 'rule', 'analytics-spec'];
const ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = v => typeof v === 'string' && v.trim() !== '' && v.length <= 1000;

function validateSlice(s) {
  const errors = [];
  const bad = (at, m) => { errors.push(`${at}: ${m}`); };
  const fields = (o, at, required, optional = []) => {
    if (!isObj(o)) { bad(at, 'must be an object'); return false; }
    for (const k of required) if (!(k in o)) bad(`${at}.${k}`, 'is required');
    for (const k of Object.keys(o)) if (!required.includes(k) && !optional.includes(k)) bad(`${at}.${k}`, 'is not a field of this schema (a slice holds knowledge only, never patient data)');
    return true;
  };
  const oneOf = (v, list, at) => { if (!list.includes(v)) bad(at, `must be one of: ${list.join(', ')}`); };
  const id = (v, at) => { if (typeof v !== 'string' || !ID.test(v)) bad(at, 'must be the id of an encyclopedia thing (lower-case words, hyphens and dots)'); };
  const ver = (v, at) => { if (typeof v !== 'string' || !VERSION.test(v)) bad(at, 'must be MAJOR.MINOR.PATCH'); };

  if (!fields(s, 'slice', ['format', 'type', 'id', 'version', 'status', 'package', 'governance', 'nodes', 'edges', 'requirements'])) return { ok: false, errors };
  if (s.format !== FORMAT) bad('slice.format', `must be "${FORMAT}"`);
  if (s.type !== TYPE) bad('slice.type', `must be "${TYPE}"`);
  id(s.id, 'slice.id'); ver(s.version, 'slice.version');
  oneOf(s.status, STATUSES, 'slice.status');

  if (fields(s.package, 'slice.package', ['kind', 'id', 'version'])) { oneOf(s.package.kind, PACKAGE_KINDS, 'slice.package.kind'); id(s.package.id, 'slice.package.id'); ver(s.package.version, 'slice.package.version'); }
  if (fields(s.governance, 'slice.governance', ['provenance', 'license'], ['reviewer'])) {
    if (!isText(s.governance.provenance)) bad('slice.governance.provenance', 'must be non-empty text');
    if (!isText(s.governance.license)) bad('slice.governance.license', 'must be non-empty text');
    if (s.status === 'draft' && 'reviewer' in s.governance) bad('slice.governance.reviewer', 'a draft has no reviewer');
    if (['reviewed', 'published'].includes(s.status) && !isText(s.governance.reviewer)) bad('slice.governance.reviewer', 'a reviewed or published slice names its reviewer');
  }

  const nodes = new Set();
  if (!Array.isArray(s.nodes) || !s.nodes.length) bad('slice.nodes', 'must be a non-empty list');
  else s.nodes.forEach((n, i) => {
    const at = `slice.nodes[${i}]`;
    if (!fields(n, at, ['kind', 'id'], ['version'])) return;
    oneOf(n.kind, NODE_KINDS, `${at}.kind`); id(n.id, `${at}.id`);
    if ('version' in n) ver(n.version, `${at}.version`);
    const k = `${n.kind}|${n.id}`;
    if (nodes.has(k)) bad(at, 'is listed twice'); else nodes.add(k);
  });
  if (s.package && s.package.id && !nodes.has(`${s.package.kind}|${s.package.id}`)) bad('slice.nodes', 'must include the package the slice belongs to');

  if (!Array.isArray(s.edges)) bad('slice.edges', 'must be a list (it may be empty)');
  else if (s.edges.length) {
    const r = validateRelationSet({ format: 'vibe-encyclopedia-relation-set/1', type: 'relation-set', id: 'slice', version: '0.1.0', name: 'slice', status: s.status === 'draft' ? 'draft' : 'reviewed', governance: s.status === 'draft' ? { provenance: 'x', license: 'x' } : { provenance: 'x', license: 'x', reviewer: 'x' }, relations: s.edges });
    for (const e of r.errors) bad('slice.edges', e.replace(/^set\.relations/, 'edges'));
    s.edges.forEach((e, i) => { if (isObj(e)) for (const end of ['from', 'to']) if (isObj(e[end]) && e[end].kind !== 'fhir-path' && !nodes.has(`${e[end].kind}|${e[end].id}`)) bad(`slice.edges[${i}].${end}`, 'is not one of the slice nodes'); });
  }

  if (!Array.isArray(s.requirements)) bad('slice.requirements', 'must be a list (it may be empty)');
  else {
    const seen = new Set();
    s.requirements.forEach((q, i) => {
      const at = `slice.requirements[${i}]`;
      if (!fields(q, at, ['element', 'atLeast'], ['everyHours', 'withinHours', 'note'])) return;
      id(q.element, `${at}.element`);
      if (!nodes.has(`element|${q.element}`)) bad(`${at}.element`, 'is not one of the slice nodes');
      if (seen.has(q.element)) bad(`${at}.element`, 'is required twice'); else seen.add(q.element);
      if (!Number.isInteger(q.atLeast) || q.atLeast < 1 || q.atLeast > 1000) bad(`${at}.atLeast`, 'must be a whole number from 1 to 1000');
      for (const k of ['everyHours', 'withinHours']) if (k in q && !(typeof q[k] === 'number' && q[k] > 0 && q[k] <= 8760)) bad(`${at}.${k}`, 'must be a number of hours above 0 and up to 8760');
      if ('note' in q && !isText(q.note)) bad(`${at}.note`, 'must be non-empty text');
    });
  }
  return { ok: errors.length === 0, errors };
}

function selftest() {
  const good = () => ({
    format: FORMAT, type: TYPE, id: 'core.example-slice', version: '0.1.0', status: 'draft',
    package: { kind: 'pathway', id: 'core.example', version: '0.1.0' },
    governance: { provenance: 'Selftest only.', license: 'Synthetic.' },
    nodes: [{ kind: 'pathway', id: 'core.example' }, { kind: 'element', id: 'core.fever' }, { kind: 'element', id: 'core.body-temperature' }],
    edges: [{ id: 'fever-signals-temperature', relationType: 'signals', from: { kind: 'element', id: 'core.fever' }, to: { kind: 'element', id: 'core.body-temperature' }, rationale: 'Selftest.', source: 'authored', reviewStatus: 'draft', version: '0.1.0' }],
    requirements: [{ element: 'core.body-temperature', atLeast: 4, everyHours: 6, withinHours: 24 }]
  });
  const errs = f => { const x = good(); f(x); return validateSlice(x).errors.join(' | '); };
  const cases = [
    ['a good slice passes', () => assert(validateSlice(good()).ok)],
    ['empty edges and requirements are allowed', () => { const x = good(); x.edges = []; x.requirements = []; assert(validateSlice(x).ok); }],
    ['an extra field (patient data) is refused', () => assert(/not a field/.test(errs(x => { x.patient = { id: 'p1' }; })))],
    ['the package must be a node', () => assert(/include the package/.test(errs(x => { x.nodes = x.nodes.slice(1); })))],
    ['an edge end must be a node', () => assert(/not one of the slice nodes/.test(errs(x => { x.edges[0].to.id = 'core.other'; })))],
    ['a draft slice cannot hold a reviewed edge', () => assert(/reviewed|reviewer/.test(errs(x => { x.edges[0].reviewStatus = 'reviewed'; })))],
    ['a draft slice has no reviewer', () => assert(/draft has no reviewer/.test(errs(x => { x.governance.reviewer = 'A'; })))],
    ['a requirement needs a whole count and positive hours', () => { assert(/atLeast/.test(errs(x => { x.requirements[0].atLeast = 0; }))); assert(/everyHours/.test(errs(x => { x.requirements[0].everyHours = -1; }))); }],
    ['a requirement element must be a node, once', () => { assert(/not one of the slice nodes/.test(errs(x => { x.requirements[0].element = 'core.fever-x'; }))); assert(/twice/.test(errs(x => { x.requirements.push({ ...x.requirements[0] }); }))); }],
    ['a node twice is refused', () => assert(/listed twice/.test(errs(x => { x.nodes.push(x.nodes[1]); })))]
  ];
  const assert = (c) => { if (!c) throw new Error('assertion failed'); };
  let failed = 0;
  for (const [name, fn] of cases) { try { fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}: ${e.message}`); } }
  return failed;
}

module.exports = { FORMAT, TYPE, STATUSES, PACKAGE_KINDS, NODE_KINDS, validateSlice, selftest };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.includes('--selftest')) process.exit(selftest() ? 1 : 0);
  let bad = 0;
  for (const f of args) { const r = validateSlice(JSON.parse(fs.readFileSync(f, 'utf8'))); console.log(r.ok ? `ok   ${f}` : `FAIL ${f}\n  ${r.errors.join('\n  ')}`); if (!r.ok) bad++; }
  process.exit(bad ? 1 : 0);
}
