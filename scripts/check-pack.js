'use strict';
// S13.06.2 (first part of S12.05): the disease pack checker. PROTOTYPE. Synthetic data only. Not for clinical use.
//   checkPack(packDir, { root }) -> { ok, faults: [{ at, message }] }     every fault is listed, never only the first
//   node scripts/check-pack.js <pack-dir> [...]     |     node scripts/check-pack.js --all [packs-dir]     (default packs-dir: packs/)
// Checks here: the manifest (scripts/pack-schema.js); the folder name is the pack id; every part is in the registry (install-list.json for pack, profile,
// disease-module, relation, analytics specs; encyclopedia/index.json for forms and elements) with the exact version AND checksum, and the file on disk still
// hashes to it; dependsOn packs exist with that exact version and have no cycle; the review rule (a reviewed pack needs every part reviewed); the synthetic
// rules file exists; and the GENERATOR rule (S13): every Cohort module and Case profile of the pack is opened and must hold a `generator` block.
// Not here yet (S13.06.3): element codes, forms, relation ends, signals ending in a form or pathway, synthetic cases.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { validatePack } = require('./pack-schema');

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

  // synthetic rules file named by the pack
  const rules = pack.synthetic && pack.synthetic.rules;
  if (typeof rules === 'string' && !fs.existsSync(path.join(packDir, rules))) bad('synthetic.rules', `the file ${rules} is missing in the pack folder`);

  return { ok: faults.length === 0, faults };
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
    if (!r.ok) bad++;
  }
  process.exit(bad ? 1 : 0);
}
