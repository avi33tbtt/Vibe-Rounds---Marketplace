#!/usr/bin/env node
'use strict';
// Encyclopedia chunk 4.5: dependency and compatibility check across every artifact type. PROTOTYPE. Synthetic data only. Not for clinical use.
// Reads encyclopedia/index.json (entries: id, type, version, status, dependencies with exact versions; docs/CONVENTIONS.md section 3).
//   checkDependencies(entries) -> { errors, warnings, notes, dependents }
// Direction is fixed (plan section 4): terminology -> element -> form, CQL library, decision-support package, analytics spec -> trajectory.
// An artifact may depend only on a LOWER layer: a form never depends on a form, a trajectory is never depended on by a form.
//   error    layer           a dependency is in the same or a higher layer (or the type has no layer yet)
//   error    cycle           the dependencies loop back
//   error    missing         a dependency is not in the index
//   error    review-order    a reviewed or published artifact depends on a draft one (a draft cannot make something reviewed)
//   warning  deprecated      depends on a deprecated artifact
//   note     newer-version   a newer version of a dependency exists: the dependent may need a new version too (CONVENTIONS section 3)
// dependents: for each id@version, who depends on it, so the effect of a change can be seen before it is made.
//   node scripts/check-dependencies.js [--json] [--strict]     exit 1 on an error (with --strict, on a warning too)
const fs = require('fs');
const path = require('path');

const LAYER = { 'terminology-reference': 0, 'encyclopedia-element': 1, form: 2, 'cql-library': 2, 'decision-support-package': 2, 'analytics-spec': 2, 'trajectory-definition': 3 };
const cmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };

function checkDependencies(entries) {
  const errors = [], warnings = [], notes = [], dependents = {};
  const list = Array.isArray(entries) ? entries : [];
  const key = e => `${e.id}@${e.version}`;
  const byKey = new Map();
  for (const e of list) { if (!byKey.has(key(e))) byKey.set(key(e), []); byKey.get(key(e)).push(e); }
  const versions = new Map();
  for (const e of list) { if (!versions.has(e.id)) versions.set(e.id, []); versions.get(e.id).push(e.version); }
  const reviewedLike = s => s === 'reviewed' || s === 'published';

  for (const e of list) {
    if (!(e.type in LAYER) && (e.dependencies || []).length) errors.push({ rule: 'layer', at: key(e), message: `type ${e.type} has no layer yet, so its dependencies cannot be checked` });
    for (const d of e.dependencies || []) {
      const dk = `${d.id}@${d.version}`;
      (dependents[dk] = dependents[dk] || []).push(key(e));
      const targets = byKey.get(dk);
      if (!targets) { errors.push({ rule: 'missing', at: key(e), message: `depends on ${dk}, which is not in the index` }); continue; }
      for (const t of targets) {
        if (e.type in LAYER && t.type in LAYER && LAYER[t.type] >= LAYER[e.type]) errors.push({ rule: 'layer', at: key(e), message: `a ${e.type} may not depend on a ${t.type} (${dk}): dependencies go down only, terminology to element to form, CQL, support, spec to trajectory` });
        if (reviewedLike(e.status) && t.status === 'draft') errors.push({ rule: 'review-order', at: key(e), message: `is ${e.status} but depends on ${dk}, which is draft` });
        if (t.status === 'deprecated') warnings.push({ rule: 'deprecated', at: key(e), message: `depends on ${dk}, which is deprecated` });
      }
      const newer = (versions.get(d.id) || []).filter(v => cmp(v, d.version) > 0).sort(cmp).pop();
      if (newer) notes.push({ rule: 'newer-version', at: key(e), message: `depends on ${dk}; ${d.id} ${newer} exists` });
    }
  }
  // cycles over id@version nodes
  const edges = new Map(list.map(e => [key(e), (e.dependencies || []).map(d => `${d.id}@${d.version}`)]));
  const state = new Map();
  const visit = (n, trail) => {
    if (state.get(n) === 2) return;
    if (state.get(n) === 1) { errors.push({ rule: 'cycle', at: n, message: `the dependencies loop: ${[...trail.slice(trail.indexOf(n)), n].join(' -> ')}` }); return; }
    state.set(n, 1);
    for (const m of edges.get(n) || []) if (edges.has(m)) visit(m, [...trail, n]);
    state.set(n, 2);
  };
  for (const n of edges.keys()) visit(n, []);
  return { errors, warnings, notes, dependents };
}

module.exports = { checkDependencies, LAYER };

if (require.main === module) {
  const args = process.argv.slice(2);
  const idx = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'encyclopedia', 'index.json'), 'utf8'));
  const r = checkDependencies(idx.entries);
  if (args.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    for (const [lvl, list] of [['ERROR', r.errors], ['WARNING', r.warnings], ['note', r.notes]]) for (const x of list) console.log(`${lvl} ${x.rule} ${x.at}: ${x.message}`);
    console.log(`dependencies: ${idx.entries.length} artifacts, ${r.errors.length} errors, ${r.warnings.length} warnings, ${r.notes.length} notes`);
  }
  if (r.errors.length || (args.includes('--strict') && r.warnings.length)) process.exit(1);
}
