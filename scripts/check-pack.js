'use strict';
// S13.06.2 (first part of S12.05): the disease pack checker. PROTOTYPE. Synthetic data only. Not for clinical use.
//   checkPack(packDir, { root }) -> { ok, faults: [{ at, message }] }     every fault is listed, never only the first
//   node scripts/check-pack.js <pack-dir> [...]     |     node scripts/check-pack.js --all [packs-dir]     (default packs-dir: packs/)
// Checks here: the manifest (scripts/pack-schema.js); the folder name is the pack id; every part is in the registry (install-list.json for pack, profile,
// disease-module, relation, analytics specs; encyclopedia/index.json for forms and elements) with the exact version AND checksum, and the file on disk still
// hashes to it; dependsOn packs exist with that exact version and have no cycle; the review rule (a reviewed pack needs every part reviewed); the synthetic
// rules file exists; and the GENERATOR rule (S13): every Cohort module and Case profile of the pack is opened and must hold a `generator` block.
// S13.06.3a: every relation set of the pack passes the relation schema; every relation end is a part of this pack or of a pack in dependsOn;
// every `signals` relation ends at a pathway, a Case analytic, a Cohort module, or an element that a `measuredBy` relation ties to a form.
// S13.06.3b1: every form of the pack passes the form schema; each field is checked against the element it names (kind, input, unit), and that element
// (exact version) must be a part of this pack or of a pack in dependsOn.
// S13.06.3b2: every code of every element of the pack (anchor codes and crosswalks) is in a code system the repo holds a terminology reference for; an anchor code
// must be in a system whose role is `anchor` (ICD and other crosswalk-only systems are crosswalks only, D3); a code with no text is a fault. Codes that are demo
// placeholders (a `demo` version, or a terminology reference with no release) are not faults: they come back in `result.unverified`, and the command line prints them.
// Not here yet (S13.06.3c): synthetic cases.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { validatePack } = require('./pack-schema');
const { validateRelationSet } = require('./relation-schema');
const { validateForm, checkFormAgainstElements } = require('./form-schema');

const REPO = path.join(__dirname, '..');
// pack part list -> [{ source: 'install' | 'encyclopedia', kinds }]
const WHERE = {
  relations: { source: 'install', kinds: ['relation'] },
  pathways: { source: 'install', kinds: ['pathway'] },
  caseProfiles: { source: 'install', kinds: ['profile'] },
  caseModules: { source: 'install', kinds: ['analytics-spec', 'analytic'] },
  cohortModules: { source: 'install', kinds: ['disease-module'] },
  forms: { source: 'encyclopedia', kinds: ['form'] },
  elements: { source: 'encyclopedia', kinds: ['encyclopedia-element'] }
};
// relation end kind -> the pack part list that must hold it (rule and fhir-path ends are held outside the repo and are not checked)
const END_PART = { element: 'elements', group: 'elements', pathway: 'pathways', 'analytics-spec': 'caseModules', module: 'cohortModules', form: 'forms' };
const GENERATOR_CARRIERS = ['cohortModules', 'caseProfiles'];
const REVIEWED = ['reviewed', 'published'];
const sha = buf => 'sha256:' + crypto.createHash('sha256').update(buf).digest('hex');
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));

function registry(root) {
  const map = new Map();   // `${kind}|${id}|${version}` -> entry
  const add = (kind, e) => map.set(`${kind}|${e.id}|${e.version}`, e);
  const il = path.join(root, 'install-list.json'), ei = path.join(root, 'encyclopedia', 'index.json');
  if (fs.existsSync(il)) for (const e of readJson(il).entries || []) add(e.kind, e);
  if (fs.existsSync(ei)) for (const e of readJson(ei).entries || []) add(e.type, e);
  return map;
}

const partList = (pack, list) => (pack && pack.parts && Array.isArray(pack.parts[list]) ? pack.parts[list] : []);
// this pack and, through dependsOn, the packs beside it (each once)
function inScope(pack, siblings, seen = new Set()) {
  const out = [pack]; seen.add(pack.id);
  for (const d of Array.isArray(pack.dependsOn) ? pack.dependsOn : []) {
    if (!d || seen.has(d.pack)) continue;
    const f = path.join(siblings, String(d.pack), 'pack.json');
    let other; try { other = readJson(f); } catch (e) { continue; }   // a missing or broken dependency is faulted under dependsOn
    if (other && typeof other === 'object' && other.parts) out.push(...inScope(other, siblings, seen));
  }
  return out;
}
// the relation sets a pack lists (files that are missing are faulted by the parts check, so they are skipped here)
function relationSets(pack, reg, root) {
  const res = [];
  for (const x of partList(pack, 'relations')) {
    const hit = reg.get(`relation|${x.id}|${x.version}`); const file = hit && path.join(root, hit.path);
    if (!file || !fs.existsSync(file)) continue;
    try { res.push({ id: x.id, set: readJson(file) }); } catch (e) { res.push({ id: x.id, error: e.message }); }
  }
  return res;
}

function checkPack(packDir, { root = REPO, siblings = path.dirname(path.resolve(packDir)), _stack = [] } = {}) {
  const faults = [], bad = (at, message) => faults.push({ at, message });
  const manifestFile = path.join(packDir, 'pack.json');
  if (!fs.existsSync(manifestFile)) { bad(manifestFile, 'there is no pack.json'); return { ok: false, faults }; }
  let pack;
  try { pack = readJson(manifestFile); } catch (e) { bad(manifestFile, `is not valid JSON (${e.message})`); return { ok: false, faults }; }
  const v = validatePack(pack);
  for (const m of v.errors) bad('pack.json', m);
  if (!pack || typeof pack !== 'object' || !pack.parts || typeof pack.parts !== 'object') return { ok: false, faults };
  if (typeof pack.id === 'string' && path.basename(path.resolve(packDir)) !== pack.id) bad('pack.json', `pack.id "${pack.id}" must be the folder name "${path.basename(path.resolve(packDir))}"`);

  // every part: in the registry, exact version, same checksum, file on disk still hashes to it
  const reg = registry(root), found = {};
  for (const [list, where] of Object.entries(WHERE)) {
    for (const x of Array.isArray(pack.parts[list]) ? pack.parts[list] : []) {
      const at = `parts.${list}: ${x && x.id}@${x && x.version}`;
      const hit = where.kinds.map(k => reg.get(`${k}|${x.id}|${x.version}`)).find(Boolean);
      if (!hit) { bad(at, `is not in the ${where.source === 'install' ? 'install list' : 'encyclopedia index'} (kind ${where.kinds.join(' or ')}, that id and exact version)`); continue; }
      if (hit.checksum !== x.checksum) bad(at, `checksum in the pack (${String(x.checksum).slice(0, 19)}...) is not the released one (${hit.checksum.slice(0, 19)}...)`);
      const file = path.join(root, hit.path);
      if (!fs.existsSync(file)) bad(at, `the file ${hit.path} is missing`);
      else if (sha(fs.readFileSync(file)) !== hit.checksum) bad(at, `the file ${hit.path} no longer has its released checksum`);
      else found[`${list}|${x.id}`] = { entry: hit, file };
      if (REVIEWED.includes(pack.status) && !REVIEWED.includes(hit.status)) bad(at, `the part is ${hit.status}, so the pack cannot be ${pack.status} (review state comes from the parts)`);
    }
  }

  // the generator rule (S13): each Cohort module and Case profile carries a `generator` block
  for (const list of GENERATOR_CARRIERS) for (const x of Array.isArray(pack.parts[list]) ? pack.parts[list] : []) {
    const f = found[`${list}|${x.id}`]; if (!f) continue;   // already faulted above
    let body; try { body = readJson(f.file); } catch (e) { bad(`parts.${list}: ${x.id}`, `cannot be read as JSON (${e.message})`); continue; }
    if (!body || typeof body.generator !== 'object' || body.generator === null || Array.isArray(body.generator))
      bad(`parts.${list}: ${x.id}`, `has no \`generator\` block (${f.entry.path}): every disease comes with its synthetic data generator`);
  }

  // dependsOn: the pack exists beside this one with that exact version; no cycle
  for (const d of Array.isArray(pack.dependsOn) ? pack.dependsOn : []) {
    const dir = path.join(siblings, String(d.pack));
    const at = `dependsOn: ${d.pack}@${d.version}`;
    if (_stack.includes(d.pack) || d.pack === pack.id) { bad(at, `makes a cycle (${[..._stack, pack.id, d.pack].join(' -> ')})`); continue; }
    if (!fs.existsSync(path.join(dir, 'pack.json'))) { bad(at, `there is no pack ${d.pack} in ${siblings}`); continue; }
    let other; try { other = readJson(path.join(dir, 'pack.json')); } catch (e) { bad(at, 'its pack.json is not valid JSON'); continue; }
    if (other.version !== d.version) bad(at, `the pack is at version ${other.version}`);
    else for (const f of checkPack(dir, { root, siblings, _stack: [..._stack, pack.id] }).faults) if (/makes a cycle/.test(f.message)) bad(at, f.message);
  }

  // S13.06.3a: relation sets of this pack: schema, every end inside the pack or its dependsOn packs, every signal ends in a form or pathway
  const scope = inScope(pack, siblings);
  const have = {}; for (const l of new Set(Object.values(END_PART))) have[l] = new Set(scope.flatMap(p => partList(p, l).map(x => x.id)));
  const measured = new Set();   // elements a measuredBy relation (this pack or a dependsOn pack) ties to a form
  for (const p of scope) for (const s of relationSets(p, reg, root)) for (const r of (s.set && Array.isArray(s.set.relations) ? s.set.relations : []))
    if (r && r.relationType === 'measuredBy' && r.from && r.to && r.to.kind === 'form') measured.add(r.from.id);
  for (const s of relationSets(pack, reg, root)) {
    const at = `parts.relations: ${s.id}`;
    if (s.error) { bad(at, `cannot be read as JSON (${s.error})`); continue; }
    const rv = validateRelationSet(s.set);
    if (!rv.ok) { for (const m of rv.errors) bad(at, `fails the relation schema: ${m}`); continue; }
    for (const r of s.set.relations) {
      for (const side of ['from', 'to']) {
        const list = END_PART[r[side].kind];
        if (list && !have[list].has(r[side].id)) bad(at, `relation ${r.id}: ${side} ${r[side].kind} \"${r[side].id}\" is not a part of this pack or of a pack in dependsOn (parts.${list})`);
      }
      if (r.relationType === 'signals' && r.to.kind === 'element' && !measured.has(r.to.id))
        bad(at, `relation ${r.id}: signals ends at element \"${r.to.id}\", which no measuredBy relation ties to a form (a signal must end in a form, a pathway, a Case analytic or a Cohort module)`);
    }
  }

  // S13.06.3b1: forms of this pack: schema, then each field against the element it names (elements of this pack or its dependsOn packs, exact version)
  const elementBodies = [];
  for (const p of scope) for (const x of partList(p, 'elements')) {
    const hit = reg.get(`encyclopedia-element|${x.id}|${x.version}`), file = hit && path.join(root, hit.path);
    if (file && fs.existsSync(file)) try { elementBodies.push(readJson(file)); } catch (e) { /* a broken element file is faulted by the parts check or left to the codes check */ }
  }
  for (const x of partList(pack, 'forms')) {
    const hit = reg.get(`form|${x.id}|${x.version}`), file = hit && path.join(root, hit.path);
    if (!file || !fs.existsSync(file)) continue;   // faulted by the parts check
    const at = `parts.forms: ${x.id}`; let form;
    try { form = readJson(file); } catch (e) { bad(at, `cannot be read as JSON (${e.message})`); continue; }
    const fv = validateForm(form);
    if (!fv.ok) { for (const m of fv.errors) bad(at, `fails the form schema: ${m}`); continue; }
    for (const d of form.dependencies) if (!elementBodies.some(e => e.id === d.id && e.version === d.version))
      bad(at, `depends on element ${d.id} ${d.version}, which is not a part of this pack or of a pack in dependsOn (parts.elements)`);
    for (const m of checkFormAgainstElements(form, elementBodies)) if (!/not found$/.test(m)) bad(at, m);
  }

  // S13.06.3b2: element codes against the terminology references (encyclopedia/index.json entries of type terminology-reference)
  const unverified = [], terms = new Map();   // system url -> { role, release, id }
  for (const e of reg.values()) if (e.type === 'terminology-reference' && e.path && fs.existsSync(path.join(root, e.path)))
    try { const t = readJson(path.join(root, e.path)); if (t && t.system) terms.set(t.system, { role: t.role, release: t.release, id: t.id }); } catch (e2) { /* an unreadable reference means its system is unknown */ }
  for (const x of partList(pack, 'elements')) {
    const f = found[`elements|${x.id}`]; if (!f) continue;
    const at = `parts.elements: ${x.id}`; let el;
    try { el = readJson(f.file); } catch (e) { bad(at, `cannot be read as JSON (${e.message})`); continue; }
    const guess = [];
    const codes = [...((el && el.anchor && Array.isArray(el.anchor.codes)) ? el.anchor.codes : []).map(c => ['anchor code', c]), ...(Array.isArray(el && el.crosswalks) ? el.crosswalks : []).map(c => ['crosswalk', c])];
    for (const [what, c] of codes) {
      const label = `${what} ${c && c.system} ${c && c.code}`;
      if (!c || typeof c.code !== 'string' || c.code.trim() === '') { bad(at, `${what} in system ${c && c.system} has no code text`); continue; }
      const t = terms.get(c.system);
      if (!t) { bad(at, `${label}: the system is not one of the repo's terminology references (${[...terms.keys()].join(', ') || 'none found'})`); continue; }
      if (what === 'anchor code' && t.role !== 'anchor') { bad(at, `${label}: ${t.id} is ${t.role}, so it can only be a crosswalk, never an anchor code`); continue; }
      if (/^demo/.test(String(c.version || c.sourceVersion || '')) || !t.release) guess.push(`${what} ${t.id} ${c.code}`);
    }
    if (guess.length) unverified.push({ at, message: `${guess.length} code(s) unverified (draft placeholders, no release checked): ${guess.join(', ')}` });
  }

  // synthetic rules file named by the pack
  const rules = pack.synthetic && pack.synthetic.rules;
  if (typeof rules === 'string' && !fs.existsSync(path.join(packDir, rules))) bad('synthetic.rules', `the file ${rules} is missing in the pack folder`);

  return { ok: faults.length === 0, faults, unverified };
}

function packDirs(base) {
  return fs.existsSync(base) ? fs.readdirSync(base, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => path.join(base, d.name)).sort() : [];
}

module.exports = { checkPack, packDirs, registry, WHERE, GENERATOR_CARRIERS };

if (require.main === module) {
  const args = process.argv.slice(2);
  const all = args.indexOf('--all');
  const dirs = all >= 0 ? packDirs(args[all + 1] || path.join(REPO, 'packs')) : args;
  if (!dirs.length) { console.error('usage: node scripts/check-pack.js <pack-dir> [...] | --all [packs-dir]'); process.exit(all >= 0 ? 0 : 2); }
  let bad = 0;
  for (const d of dirs) {
    const r = checkPack(d);
    console.log(r.ok ? `ok   ${d}` : `FAIL ${d}\n${r.faults.map(f => `  ${f.at}: ${f.message}`).join('\n')}`);
    for (const u of r.unverified || []) console.log(`  unverified ${u.at}: ${u.message}`);
    if (!r.ok) bad++;
  }
  process.exit(bad ? 1 : 0);
}
