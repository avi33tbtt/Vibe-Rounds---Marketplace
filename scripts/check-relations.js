'use strict';
// Encyclopedia chunk 3.3: relation checks across all relation sets. Prototype, synthetic data only.
//   node scripts/check-relations.js            report; exit 1 on an error
//   node scripts/check-relations.js --strict   warnings count as errors too
// Errors: a set that fails its own schema, a cycle in requires / memberOf / involves, the same relation written twice, a relation in a
// reviewed or published set that points at something that does not exist. Warnings: the same dangling end in a draft set (drafts may point
// at elements not written yet). Notes: ends that live outside this repo and cannot be checked here (forms are in VCF, rules and fhir-path
// are not held here). S20.04b: the unit of a `value` condition must be the unit of the element that holds that code
// (error in any set; no such element is a dangling end). Where each kind is looked up: element -> encyclopedia-element files (exact version when given);
// pathway, group, analytics-spec -> index.json entries of type pathway, element-group, analytics-package (or an encyclopedia element for a group).
// S5.12c: an analytics-spec end is also looked up in encyclopedia/analytics-spec files (exact version when given).
// S5.12d1: a `module` end (a Cohort disease module) is looked up in install-list.json, entries of kind disease-module (exact version when given); the disease modules are not in index.json.
// S7.11b (owner decision A, 2026-12-11): a pathway end may also be an encyclopedia trajectory-definition (exact version when given).

const fs = require('fs');
const path = require('path');
const { validateRelationSet } = require('./relation-schema');

const ROOT = path.join(__dirname, '..');
const ACYCLIC = ['requires', 'memberOf', 'involves'];
const UNCHECKED = ['form', 'rule', 'fhir-path'];
const INDEX_TYPE = { pathway: 'pathway', group: 'element-group', 'analytics-spec': 'analytics-package' };

// every `value` leaf of a `when` condition that passed the schema
const valueLeaves = (x, out = []) => {
  if (!x) return out;
  if (x.op === 'value') out.push(x);
  for (const k of ['all', 'any']) if (x[k]) x[k].forEach(c => valueLeaves(c, out));
  if (x.not) valueLeaves(x.not, out);
  return out;
};

// sets: [{ file, set }], elements: [{id, version, value?, anchor?}], market: [{id, type}]
function checkRelations({ sets, elements, market, trajectories = [], specs = [], modules = [] }) {
  const errors = [], warnings = [], notes = [];
  const elementKey = new Set(elements.map(e => `${e.id}@${e.version}`)), elementId = new Set(elements.map(e => e.id));
  const marketKey = new Set(market.map(e => `${e.type}|${e.id}`));
  const trajectoryKey = new Set(trajectories.map(t => `${t.id}@${t.version}`)), trajectoryId = new Set(trajectories.map(t => t.id));
  const specKey = new Set(specs.map(t => `${t.id}@${t.version}`)), specId = new Set(specs.map(t => t.id));   // S5.12c: encyclopedia analytics-spec files
  const moduleKey = new Set(modules.map(t => `${t.id}@${t.version}`)), moduleId = new Set(modules.map(t => t.id));   // S5.12d1: install-list disease-module entries
  const edges = {}, seenRel = new Map();
  const units = new Map();   // "<system>|<code>" -> units of the quantity elements that hold the code
  for (const e of elements) {
    if (!e.value || e.value.valueType !== 'quantity') continue;
    for (const c of (e.anchor && e.anchor.codes) || []) {
      const k = `${c.system}|${c.code}`;
      if (!units.has(k)) units.set(k, new Set());
      units.get(k).add(e.value.unit);
    }
  }

  for (const { file, set } of sets) {
    const v = validateRelationSet(set);
    if (!v.ok) { for (const e of v.errors) errors.push(`${file}: ${e}`); continue; }
    const strict = ['reviewed', 'published'].includes(set.status);
    set.relations.forEach(r => {
      const where = `${file}: relation ${r.id}`;
      for (const side of ['from', 'to']) {
        const e = r[side];
        if (UNCHECKED.includes(e.kind)) { notes.push(`${where}: ${side} ${e.kind} "${e.id}" is held outside this repo, not checked`); continue; }
        let found;
        if (e.kind === 'element') found = e.version ? elementKey.has(`${e.id}@${e.version}`) : elementId.has(e.id);
        else if (e.kind === 'group') found = marketKey.has(`element-group|${e.id}`) || elementId.has(e.id);
        else if (e.kind === 'pathway' && (e.version ? trajectoryKey.has(`${e.id}@${e.version}`) : trajectoryId.has(e.id))) found = true;
        else if (e.kind === 'analytics-spec' && (e.version ? specKey.has(`${e.id}@${e.version}`) : specId.has(e.id))) found = true;
        else if (e.kind === 'module') found = e.version ? moduleKey.has(`${e.id}@${e.version}`) : moduleId.has(e.id);
        else found = marketKey.has(`${INDEX_TYPE[e.kind]}|${e.id}`);
        if (!found) (strict ? errors : warnings).push(`${where}: ${side} ${e.kind} "${e.id}${e.version ? ' ' + e.version : ''}" does not exist`);
      }
      for (const leaf of valueLeaves(r.when)) {
        const known = units.get(leaf.concept);
        if (!known) (strict ? errors : warnings).push(`${where}: no quantity element holds ${leaf.concept}, so the unit "${leaf.unit}" cannot be checked`);
        else if (!known.has(leaf.unit)) errors.push(`${where}: wrong unit "${leaf.unit}" for ${leaf.concept}; the element uses "${[...known].sort().join('", "')}" (no conversion)`);
      }
      const key = `${r.relationType}|${r.from.kind}:${r.from.id}|${r.to.kind}:${r.to.id}`;
      if (seenRel.has(key)) errors.push(`${where}: the same relation is already written in ${seenRel.get(key)}`);
      else seenRel.set(key, `${file}: ${r.id}`);
      if (ACYCLIC.includes(r.relationType)) {
        const t = (edges[r.relationType] = edges[r.relationType] || new Map());
        const f = `${r.from.kind}:${r.from.id}`;
        if (!t.has(f)) t.set(f, []);
        t.get(f).push({ to: `${r.to.kind}:${r.to.id}`, at: `${file}: ${r.id}` });
      }
    });
  }

  for (const [type, graph] of Object.entries(edges)) {
    const state = new Map(), stack = [];
    const visit = n => {
      state.set(n, 1); stack.push(n);
      for (const { to } of graph.get(n) || []) {
        if (state.get(to) === 1) errors.push(`cycle in ${type}: ${[...stack.slice(stack.indexOf(to)), to].join(' -> ')}`);
        else if (!state.has(to)) visit(to);
      }
      stack.pop(); state.set(n, 2);
    };
    for (const n of [...graph.keys()].sort()) if (!state.has(n)) visit(n);
  }
  return { errors, warnings, notes };
}

function load(root = ROOT) {
  const readAll = type => {
    const dir = path.join(root, 'encyclopedia', type);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).sort().flatMap(id => fs.readdirSync(path.join(dir, id)).sort().map(f => {
      const file = `encyclopedia/${type}/${id}/${f}`;
      try { return { file, obj: JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')) }; } catch (e) { return { file, obj: null, bad: e.message }; }
    }));
  };
  const idx = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  const market = (Array.isArray(idx) ? idx : idx.entries).map(e => ({ id: e.id, type: e.type }));
  const rs = readAll('relation-set');
  let modules = [];   // S5.12d1: a missing or unreadable install list means no module is found (a reviewed relation to one is then an error)
  try { const il = JSON.parse(fs.readFileSync(path.join(root, 'install-list.json'), 'utf8')); modules = (Array.isArray(il.entries) ? il.entries : []).filter(e => e && e.kind === 'disease-module').map(e => ({ id: e.id, version: e.version })); } catch (e) { /* no install list */ }
  return {
    sets: rs.map(x => ({ file: x.file, set: x.obj === null ? { format: 'unreadable', error: x.bad } : x.obj })),
    elements: readAll('encyclopedia-element').filter(x => x.obj).map(x => ({ id: x.obj.id, version: x.obj.version, value: x.obj.value, anchor: x.obj.anchor })),
    market,
    trajectories: readAll('trajectory-definition').filter(x => x.obj).map(x => ({ id: x.obj.id, version: x.obj.version })),
    specs: readAll('analytics-spec').filter(x => x.obj).map(x => ({ id: x.obj.id, version: x.obj.version })),
    modules
  };
}

module.exports = { checkRelations, load };

if (require.main === module) {
  const strict = process.argv.includes('--strict');
  const r = checkRelations(load());
  for (const n of r.notes) console.log(`note    ${n}`);
  for (const w of r.warnings) console.log(`warning ${w}`);
  for (const e of r.errors) console.error(`ERROR   ${e}`);
  const bad = r.errors.length + (strict ? r.warnings.length : 0);
  console.log(`${r.errors.length} error(s), ${r.warnings.length} warning(s), ${r.notes.length} note(s)`);
  process.exit(bad ? 1 : 0);
}
