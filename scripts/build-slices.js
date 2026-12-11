'use strict';
// S7.11d: one connectome slice per trajectory definition, at slices/<package id>/<version>.json. PROTOTYPE. Synthetic data only. Not for clinical use.
//   node scripts/build-slices.js            write the slices
//   node scripts/build-slices.js --check    fail if a slice is missing, stale, invalid or has no package
// Nodes: the package, its elements and forms, and the other end of each edge. Edges: relations that start at one of the package's elements,
// copied unchanged (none invented; a draft slice takes draft edges only). Requirements: the package's own, or none. Deterministic.
const fs = require('fs');
const path = require('path');
const { validateSlice } = require('./slice-schema');
const { load } = require('./check-relations');

const ROOT = path.join(__dirname, '..');
const slicePathOf = (id, version) => `slices/${id}/${version}.json`;

function buildSlice(pkg, sets) {
  const nodes = new Map();
  const add = (kind, id, version) => { const k = `${kind}|${id}`; if (!nodes.has(k)) nodes.set(k, { kind, id, ...(version ? { version } : {}) }); };
  add('pathway', pkg.id, pkg.version);
  for (const d of pkg.dependencies) add(d.kind, d.id, d.version);
  const elements = new Set(pkg.dependencies.filter(d => d.kind === 'element').map(d => d.id));
  const edges = sets.flatMap(s => s.relations ?? [])
    .filter(r => r.from.kind === 'element' && elements.has(r.from.id) && (pkg.status !== 'draft' ? r.reviewStatus !== 'draft' : r.reviewStatus === 'draft'))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const r of edges) if (r.to.kind !== 'fhir-path') add(r.to.kind, r.to.id, r.to.version);
  return {
    format: 'vibe-connectome-slice/1', type: 'connectome-slice', id: `${pkg.id}-slice`, version: pkg.version, status: pkg.status,
    package: { kind: 'pathway', id: pkg.id, version: pkg.version },
    governance: { provenance: 'Built by scripts/build-slices.js from the package and the relation sets. Synthetic.', license: pkg.governance.license, ...(pkg.status !== 'draft' ? { reviewer: pkg.governance.reviewer } : {}) },
    nodes: [...nodes.values()], edges, requirements: pkg.requirements ?? []
  };
}

// -> Map(slice path -> file text)
function buildAll(root = ROOT) {
  const dir = path.join(root, 'encyclopedia', 'trajectory-definition');
  const sets = load(root).sets.map(s => s.set);
  const out = new Map();
  for (const id of fs.readdirSync(dir).sort()) for (const f of fs.readdirSync(path.join(dir, id)).sort()) {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, id, f), 'utf8'));
    const slice = buildSlice(pkg, sets);
    const v = validateSlice(slice);
    if (!v.ok) throw new Error(`${pkg.id}: ${v.errors.join('; ')}`);
    out.set(slicePathOf(pkg.id, pkg.version), JSON.stringify(slice, null, 2) + '\n');
  }
  return out;
}

function check(root = ROOT) {
  const want = buildAll(root), problems = [];
  for (const [p, text] of want) {
    const file = path.join(root, p);
    if (!fs.existsSync(file)) problems.push(`${p}: slice is missing`);
    else if (fs.readFileSync(file, 'utf8') !== text) problems.push(`${p}: slice is stale or altered`);
  }
  const dir = path.join(root, 'slices');
  if (fs.existsSync(dir)) for (const id of fs.readdirSync(dir)) for (const f of fs.readdirSync(path.join(dir, id))) if (!want.has(`slices/${id}/${f}`)) problems.push(`slices/${id}/${f}: no package for this slice`);
  return problems;
}

module.exports = { buildSlice, buildAll, check, slicePathOf };

if (require.main === module) {
  if (process.argv.includes('--check')) {
    const p = check();
    p.forEach(x => console.error(x));
    if (p.length) process.exit(1);
    console.log('slices are current');
  } else for (const [p, text] of buildAll()) {
    fs.mkdirSync(path.dirname(path.join(ROOT, p)), { recursive: true });
    fs.writeFileSync(path.join(ROOT, p), text);
    console.log(`wrote ${p}`);
  }
}
