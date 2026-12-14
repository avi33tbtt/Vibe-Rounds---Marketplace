// Import the DM2, HTN and CKD content of the two FHIR apps into fhir/ (row CAT-2). Prototype. Synthetic data only. Not for clinical use.
//   node scripts/import-fhir.js --case-app <checkout> --cohort-app <checkout>
// Maintainer script. It reads two clean git checkouts (after `npm ci` in each), copies the definition files byte for byte and
// writes fhir/manifest.json: one record per file (sha256, size, source repo, commit and path) and one per analytic.
// It loads each app's own modules to read analytic ids and titles, so run it only on checkouts you trust.
// No network. Writes nothing outside fhir/. Same inputs give the same bytes (no dates in the output).
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const sha = (b) => createHash('sha256').update(b).digest('hex');
const RULES = require('./cohort-rules-file.js');   // S34.08b: the Cohort rule pack as a second file (role disease-rules)

export const REPOS = {
  case: 'avi33tbtt/VibeRounds-Case-Based-Clinical-Analytics-App',
  cohort: 'avi33tbtt/VibeRounds-Clinical-Analytics-App'
};
// What is imported. Everything else in the apps (other templates, other analytics) is left out on purpose: this market
// carries the DM2, HTN and CKD examples, plus the analytics that their pathways call.
export const CASE_TEMPLATES = ['dm2-comprehensive', 'htn-comprehensive', 'dm2-htn-cardiometabolic', 'ckd'];
export const COHORT_MODULES = ['dm2', 'htn', 'dm2-htn', 'ckd'];
// S13.07b: modules written here because no app carries them (a user installs them). Source: authored/cohort/modules/<key>.json, committed first;
// the import copies it byte for byte, so it is kept on every import. It is checked by the Cohort checkout's own module validator.
export const AUTHORED_COHORT_MODULES = ['hf', 'copd'];
// S13.08e: the same for Case: a disease profile and its pathway written here (authored/case/profiles/<key>.json, authored/case/pathways/<key>.json). The profile may carry
// an `analytic` block, so its analytic `<key>-review` is made by the Case checkout's case-profile-analytic.js, not found in its static catalogs.
export const AUTHORED_CASE_DISEASES = ['hf', 'copd', 'fever', 'snake-bite'];
const HERE = 'avi33tbtt/Vibe-Rounds---Marketplace';

// S7.13: a DRAFT SNOMED CT condition code for each pathway, beside the words in `appliesWhen.conditions`. The codes live here and in
// fhir/manifest.json (case.pathways[].appliesWhen.codes), never in the copied template files, which stay byte for byte as in the Case app.
// Written from memory and NOT verified against a SNOMED CT release (S0.10); real codes replace them in S10.
const DM2 = { system: 'SNOMED', code: '44054006', display: 'Type 2 diabetes mellitus', status: 'draft' };
const HTN = { system: 'SNOMED', code: '38341003', display: 'Hypertensive disorder', status: 'draft' };
const CKD = { system: 'SNOMED', code: '709044004', display: 'Chronic kidney disease', status: 'draft' };
const HF = { system: 'SNOMED', code: '84114007', display: 'Heart failure', status: 'draft' };
const COPD = { system: 'SNOMED', code: '13645005', display: 'Chronic obstructive lung disease', status: 'draft' };
const FEVER = { system: 'SNOMED', code: '386661006', display: 'Fever', status: 'draft' };
const SNAKE = { system: 'SNOMED', code: '75478009', display: 'Snake bite', status: 'draft' };
export const PATHWAY_CODES = { 'dm2-comprehensive': [DM2], 'htn-comprehensive': [HTN], 'dm2-htn-cardiometabolic': [DM2, HTN], ckd: [CKD], hf: [HF], copd: [COPD], fever: [FEVER], 'snake-bite': [SNAKE] };

const TOPICS = { dm2: ['diabetes'], htn: ['hypertension'], 'dm2-htn': ['diabetes', 'hypertension'], ckd: ['chronic-kidney-disease'], hf: ['heart-failure'], copd: ['copd'], fever: ['fever'], 'snake-bite': ['snake-envenomation'] };
// Topic of a case analytic from its id. Shared analytics (case-snapshot, lab-trends ...) are `general`.
export const caseTopics = (id) => (id.startsWith('dm2-htn') ? TOPICS['dm2-htn'] : id.startsWith('dm2-') ? TOPICS.dm2 : id.startsWith('htn-') ? TOPICS.htn : id === 'ckd' || id.startsWith('ckd-') ? TOPICS.ckd : id === 'hf' || id.startsWith('hf-') ? TOPICS.hf : id === 'snake-bite' || id.startsWith('snake-bite-') ? TOPICS['snake-bite'] : ['general']);
// Ids of the pathways (dm2-comprehensive, htn-comprehensive, dm2-htn-cardiometabolic) follow the same prefixes, so caseTopics serves both.

const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim();
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };

function checkout(dir, repo) {
  const d = resolve(dir);
  if (git(d, 'status', '--porcelain') !== '') throw new Error(`${d} has uncommitted changes; provenance would not be exact`);
  return { dir: d, repo, commit: git(d, 'rev-parse', 'HEAD') };
}

// Copy one file byte for byte; returns its manifest record.
function copyFile(src, srcPath, destRel, role) {
  const bytes = readFileSync(join(src.dir, srcPath));
  const dest = join(ROOT, destRel);
  mkdirSync(join(dest, '..'), { recursive: true });
  writeFileSync(dest, bytes);
  return { path: destRel, role, sha256: sha(bytes), bytes: bytes.length, source: { repo: src.repo, commit: src.commit, path: srcPath } };
}

// The authored file at its last commit: that commit is its provenance, so an uncommitted change is refused.
function authoredAt(path) {
  if (git(ROOT, 'status', '--porcelain', '--', path) !== '') throw new Error(`${path} has uncommitted changes; provenance would not be exact`);
  const commit = git(ROOT, 'log', '-1', '--format=%H', '--', path);
  if (!commit) throw new Error(`${path} is not committed`);
  return { src: { dir: resolve(ROOT), repo: HERE, commit }, path };
}
const authored = (key) => authoredAt(`authored/cohort/modules/${key}.json`);

export function importFhir({ caseDir, cohortDir }) {
  const cs = checkout(caseDir, REPOS.case), co = checkout(cohortDir, REPOS.cohort);
  rmSync(join(ROOT, 'fhir'), { recursive: true, force: true });
  mkdirSync(join(ROOT, 'fhir'), { recursive: true });
  const files = [];
  const json = (src, p) => JSON.parse(readFileSync(join(src.dir, p), 'utf8'));

  // ---- case app: pathways (templates), their profiles, analytics ----
  const profiles = ['dm2', 'htn', 'dm2-htn', 'ckd'].map((k) => ({ k, p: json(cs, `profiles/${k}.json`) }));
  const pathways = [];
  for (const key of CASE_TEMPLATES) {
    const t = json(cs, `templates/${key}.json`);
    const f = [copyFile(cs, `templates/${key}.json`, `fhir/case/pathways/${key}.json`, 'template')];
    for (const { k, p } of profiles) if (p.template === key) f.push(copyFile(cs, `profiles/${k}.json`, `fhir/case/profiles/${k}.json`, 'profile'));
    pathways.push({
      id: key, title: t.title, status: t.status, topics: caseTopics(key),
      appliesWhen: { ...t.appliesWhen, codes: PATHWAY_CODES[key] }, steps: t.steps.map((s) => ({ analytic: s.analytic, optional: !!s.optional })), files: f.map((x) => x.path)
    });
    files.push(...f);
  }
  // ---- case app: diseases written here (S13.08e). Checked with the checkout's own validators before anything is copied. ----
  const P = require(join(cs.dir, 'disease-profile.js')), TR = require(join(cs.dir, 'template-routes.js')), PA = require(join(cs.dir, 'case-profile-analytic.js'));
  const made = [];
  for (const key of AUTHORED_CASE_DISEASES) {
    const ps = authoredAt(`authored/case/profiles/${key}.json`), ts = authoredAt(`authored/case/pathways/${key}.json`);
    const profile = json(ps.src, ps.path), t = json(ts.src, ts.path);
    P.setActive(() => ({ profiles: [profile], pathways: [t], problems: [], seeded: [] })); TR.setActive(() => ({ pathways: [t], problems: [] }));
    try {
      const chk = P.loadProfilesChecked(), tr = TR.loadTemplates();
      const errs = [...chk.errors, ...tr.errors].filter((e) => new RegExp(`\\b${key}\\b|${key}-`).test(JSON.stringify(e)) || JSON.stringify(e).includes(`"${key}`));
      if (errs.length || !chk.profiles.some((x) => x.key === key) || !tr.templates.some((x) => x.key === key) || profile.key !== key || t.key !== key) throw new Error(`${ps.path} and ${ts.path} are not accepted by the case app: ${JSON.stringify(errs)}`);
      made.push(...PA.analytics().filter((a) => a.id === `${key}-review`));
    } finally { P.setActive(() => ({ profiles: [], pathways: [], problems: [], seeded: [] })); TR.setActive(() => ({ pathways: [], problems: [] })); }
    const f = [copyFile(ts.src, ts.path, `fhir/case/pathways/${key}.json`, 'template'), copyFile(ps.src, ps.path, `fhir/case/profiles/${key}.json`, 'profile')];
    pathways.push({ id: key, title: t.title, status: t.status, topics: caseTopics(key), appliesWhen: { ...t.appliesWhen, codes: PATHWAY_CODES[key] }, steps: t.steps.map((s) => ({ analytic: s.analytic, optional: !!s.optional })), files: f.map((x) => x.path) });
    files.push(...f);
  }
  const dmHtn = require(join(cs.dir, 'case-dm-htn.js')).ANALYTICS;
  const shared = require(join(cs.dir, 'case-catalog.js')).ANALYTICS;
  const ckd = require(join(cs.dir, 'case-ckd.js')).ANALYTICS;
  const wanted = new Set(pathways.flatMap((p) => p.steps.map((s) => s.analytic)));
  const byId = new Map([...shared, ...dmHtn, ...ckd, ...made].map((a) => [a.id, a]));
  const caseAnalytics = [...wanted].sort().map((id) => {
    const a = byId.get(id);
    if (!a) throw new Error(`pathway step ${id} is not an analytic of the case app`);
    const inDmHtn = dmHtn.some((x) => x.id === id);
    return {
      id, title: a.title, version: String(a.version), topics: caseTopics(id),
      modes: ['v1', 'v2', 'v3', 'v4', 'v5'].filter((m) => typeof a[m] === 'function').map((m) => m.toUpperCase()),
      implementedIn: { repo: cs.repo, commit: cs.commit, path: inDmHtn ? 'case-dm-htn.js' : ckd.some((x) => x.id === id) ? 'case-ckd.js' : made.some((x) => x.id === id) ? 'case-profile-analytic.js' : 'case-catalog.js' },
      usedBy: pathways.filter((p) => p.steps.some((s) => s.analytic === id)).map((p) => p.id)
    };
  });

  // ---- cohort app: disease modules and the analytics each one builds ----
  const dm = require(join(co.dir, 'disease-module.js'));
  const loaded = dm.loadProfiles();
  const modules = [], cohortAnalytics = [];
  for (const key of [...COHORT_MODULES, ...AUTHORED_COHORT_MODULES]) {
    let prof = loaded.get(key), source = { src: co, path: `disease-modules/${key}.json` };
    if (AUTHORED_COHORT_MODULES.includes(key)) {
      if (prof) throw new Error(`disease module ${key} is now carried by the cohort app; remove it from AUTHORED_COHORT_MODULES`);
      source = authored(key);
      prof = json(source.src, source.path);
      const v = dm.validateProfile(prof);
      if (!v.ok || prof.key !== key) throw new Error(`${source.path} is not a valid disease module: ${v.errors.join('; ') || 'its key must be the file name'}`);
    }
    if (!prof) throw new Error(`disease module ${key} did not load in the cohort app`);
    const f = copyFile(source.src, source.path, `fhir/cohort/modules/${key}.json`, 'disease-module');
    files.push(f);
    // S34.08b: a version 2 module comes with its rule pack: carried as a second file, refused when missing, changed or not the pinned one. Version 1 modules have none.
    let rulesFile = null;
    if (!AUTHORED_COHORT_MODULES.includes(key)) {
      const r = RULES.readFromCheckout(co.dir, key, JSON.parse(readFileSync(join(ROOT, f.path), 'utf8')));
      if (r) { rulesFile = copyFile(co, r.path, RULES.destRel(key), RULES.ROLE); files.push(rulesFile); }
    }
    const out = [];
    dm.register({ S: (id, title) => ({ id, title }), def: (d) => out.push(d) }, new Map([[key, prof]]));
    const prefix = key.replace(/-/g, '_') + '_';   // the app names its analytics <key with underscores>_<name>
    const built = out.map((d) => d.id.slice(prefix.length));
    modules.push({ key, title: prof.title, version: prof.version, status: prof.status, topics: TOPICS[key], file: f.path, ...(rulesFile ? { rules: rulesFile.path } : {}), declared: prof.analytics, notBuilt: prof.analytics.filter((n) => !built.includes(n)) });
    for (const d of out) {
      cohortAnalytics.push({
        id: d.id, title: d.title, topics: TOPICS[key], module: key, modes: (d.only || []).map((m) => m.toUpperCase()),
        description: d.description, file: f.path,
        implementedIn: { repo: co.repo, commit: co.commit, path: 'disease-module.js' }
      });
    }
  }

  const manifest = {
    format: 'vibe-market-fhir/1',
    sources: { case: { repo: cs.repo, commit: cs.commit }, cohort: { repo: co.repo, commit: co.commit } },
    files: files.sort((a, b) => a.path.localeCompare(b.path)),
    case: { pathways, analytics: caseAnalytics },
    cohort: { modules, analytics: cohortAnalytics }
  };
  writeFileSync(join(ROOT, 'fhir', 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const c = arg('--case-app'), h = arg('--cohort-app');
  if (!c || !h) { console.error('usage: node scripts/import-fhir.js --case-app <checkout> --cohort-app <checkout>'); process.exit(2); }
  const m = importFhir({ caseDir: c, cohortDir: h });
  console.log(`imported ${m.files.length} files, ${m.case.pathways.length} case pathways, ${m.case.analytics.length} case analytics, ${m.cohort.modules.length} cohort modules, ${m.cohort.analytics.length} cohort analytics`);
}
