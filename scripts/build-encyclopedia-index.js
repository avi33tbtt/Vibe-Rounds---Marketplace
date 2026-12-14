'use strict';
// Encyclopedia chunk 1.5 (docs/CONVENTIONS.md section 1). Prototype, synthetic data only.
//   node scripts/build-encyclopedia-index.js            write encyclopedia/index.json
//   node scripts/build-encyclopedia-index.js --check    write nothing; exit 1 when the index is out of date or a file is invalid
// One entry per encyclopedia/<type>/<id>/<version>.json: id, type, version, sha256 checksum of the file bytes, path, dependencies
// (exact versions), review status. Only `encyclopedia-element`, `relation-set`, `terminology-reference`, `form`, `trajectory-definition` and `decision-support-package` and `cql-library` and `analytics-spec` have a validator so far; a file of another type is refused.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { validateElement } = require('./element-schema');
const { validateRelationSet } = require('./relation-schema');
const { validateTerminology } = require('./terminology-schema');
const { validateForm, checkFormAgainstElements } = require('./form-schema');
const { validateTrajectory, checkTrajectoryAgainst } = require('./trajectory-schema');
const { validateSupport, checkSupportAgainstElements } = require('./support-schema');
const { validateCqlLibrary, checkCqlAgainstElements } = require('./cql-schema');
const { validateAnalyticsSpec, checkSpecAgainstElements } = require('./analytics-spec-schema');
const { validatePackageV2, NEW_TYPES } = require('./package-v2-schema');   // S25.02

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'encyclopedia');
const INDEX = path.join(DIR, 'index.json');
const FORMAT = 'vibe-encyclopedia/1';
const VALIDATORS = { ...Object.fromEntries(NEW_TYPES.map(t => [t, validatePackageV2])), 'encyclopedia-element': validateElement, 'relation-set': validateRelationSet, 'terminology-reference': validateTerminology, form: validateForm, 'trajectory-definition': validateTrajectory, 'decision-support-package': validateSupport, 'cql-library': validateCqlLibrary, 'analytics-spec': validateAnalyticsSpec };
const SKIP = new Set(['index.json', 'projections']);

function build() {
  const entries = [], problems = [], parsed = [];
  const types = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter(n => !SKIP.has(n)).sort() : [];
  for (const type of types) {
    const tdir = path.join(DIR, type);
    if (!fs.statSync(tdir).isDirectory()) { problems.push(`encyclopedia/${type}: not a type folder`); continue; }
    for (const id of fs.readdirSync(tdir).sort()) {
      for (const f of fs.readdirSync(path.join(tdir, id)).sort()) {
        const rel = `encyclopedia/${type}/${id}/${f}`;
        const bytes = fs.readFileSync(path.join(ROOT, rel));
        let obj;
        try { obj = JSON.parse(bytes.toString('utf8')); } catch (e) { problems.push(`${rel}: not valid JSON (${e.message})`); continue; }
        const version = f.replace(/\.json$/, '');
        if (!/\.json$/.test(f)) { problems.push(`${rel}: not a .json file`); continue; }
        if (obj.type !== type || obj.id !== id || obj.version !== version) problems.push(`${rel}: type, id and version inside the file must match its folder and file name`);
        const validate = VALIDATORS[type];
        if (!validate) problems.push(`${rel}: no validator exists yet for type "${type}"`);
        else for (const e of validate(obj).errors) problems.push(`${rel}: ${e}`);
        parsed.push(obj);
        const deps = (obj.dependencies || []).filter(d => d && (d.kind === 'element' || d.kind === 'form')).map(d => ({ id: d.id, version: d.version }));
        entries.push({ id, type, version, checksum: 'sha256:' + crypto.createHash('sha256').update(bytes).digest('hex'), path: rel, dependencies: deps, status: obj.status, ...Object.fromEntries(['publisher', 'origin'].filter(k => obj[k] !== undefined && obj.type !== 'terminology-reference').map(k => [k, obj[k]])) });
      }
    }
  }
  const have = new Set(entries.map(e => `${e.id}@${e.version}`));
  for (const e of entries) for (const d of e.dependencies) if (!have.has(`${d.id}@${d.version}`)) problems.push(`${e.path}: depends on ${d.id} ${d.version}, which is not in the encyclopedia`);
  const elements = parsed.filter(o => o.type === 'encyclopedia-element');
  for (const o of parsed) if (o.type === 'form' && validateForm(o).ok) for (const m of checkFormAgainstElements(o, elements)) problems.push(`encyclopedia/form/${o.id}/${o.version}.json: ${m}`);
  for (const o of parsed) if (o.type === 'decision-support-package' && validateSupport(o).ok) for (const m of checkSupportAgainstElements(o, elements)) problems.push(`encyclopedia/decision-support-package/${o.id}/${o.version}.json: ${m}`);
  for (const o of parsed) if (o.type === 'cql-library' && validateCqlLibrary(o).ok) for (const m of checkCqlAgainstElements(o, elements)) problems.push(`encyclopedia/cql-library/${o.id}/${o.version}.json: ${m}`);
  const packageExists = (id, v) => fs.existsSync(path.join(ROOT, 'artefacts', id, `${v}.json`));
  for (const o of parsed) if (o.type === 'analytics-spec' && validateAnalyticsSpec(o).ok) for (const m of checkSpecAgainstElements(o, elements, { packageExists })) problems.push(`encyclopedia/analytics-spec/${o.id}/${o.version}.json: ${m}`);
  const forms = parsed.filter(o => o.type === 'form');
  for (const o of parsed) if (o.type === 'trajectory-definition' && validateTrajectory(o).ok) for (const m of checkTrajectoryAgainst(o, { elements, forms })) problems.push(`encyclopedia/trajectory-definition/${o.id}/${o.version}.json: ${m}`);
  return { text: JSON.stringify({ format: FORMAT, entries }, null, 2) + '\n', problems };
}

if (require.main === module) {
  const check = process.argv.includes('--check');
  const { text, problems } = build();
  if (problems.length) { for (const p of problems) console.error(`ENC-INVALID ${p}`); process.exit(1); }
  if (check) {
    const now = fs.existsSync(INDEX) ? fs.readFileSync(INDEX, 'utf8') : '';
    if (now !== text) { console.error('ENC-STALE encyclopedia/index.json does not match the files (a file was added, changed or removed).\nin plain words: a released file must not change; make a new version, then run: node scripts/build-encyclopedia-index.js'); process.exit(1); }
    console.log('encyclopedia/index.json is current');
  } else { fs.writeFileSync(INDEX, text); console.log(`wrote encyclopedia/index.json (${JSON.parse(text).entries.length} entries)`); }
}
module.exports = { build };
