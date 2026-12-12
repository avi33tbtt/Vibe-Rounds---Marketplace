'use strict';
// S13.06.1: shape of a disease pack manifest, format vibe-disease-pack/1 (docs/DISEASE_PACK.md section 3). PROTOTYPE. Synthetic data only. Not for clinical use.
//   validatePack(object) -> { ok, errors }     the manifest alone; no part file is read here (the checker, S13.06.2, reads them)
// A pack names every part of one disease by id, exact version and checksum. It adds no clinical content. Every field is closed.
// S13: every disease comes with its own synthetic data generator (owner rule 1). The generator is a `generator` block inside a Cohort module or a
// Case profile, so a pack must list at least one of `cohortModules` or `caseProfiles`; the checker (S13.06.2) opens it and names a missing block.
// Review state is derived and never typed in by a tool: `reviewed` or higher needs a named reviewer (DISEASE_PACK.md section 3).
// Pure, no dependencies, no network. Run: node scripts/pack-schema.js <pack.json> [...]   |   node scripts/pack-schema.js --selftest
const fs = require('fs');

const FORMAT = 'vibe-disease-pack/1';
const STATUSES = ['draft', 'reviewed', 'published', 'deprecated'];
const PARTS = ['relations', 'forms', 'pathways', 'caseProfiles', 'caseModules', 'cohortModules', 'elements'];
const GENERATOR_CARRIERS = ['cohortModules', 'caseProfiles'];
const ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const FORM_VERSION = /^\d+$/;   // S12.06c: a released VCF form carries a whole-number version (`1`); only the `forms` list takes it
const PART_VERSION = /^(\d+\.\d+\.\d+|unversioned)$/;   // a file that carries no version (Case profiles, fhir/ pathways) is listed as `unversioned`; its checksum pins the exact bytes
const SHA = /^sha256:[0-9a-f]{64}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v, max = 1000) => typeof v === 'string' && v.trim() !== '' && v.length <= max;

function validatePack(p) {
  const errors = [];
  const bad = (at, m) => { errors.push(`${at}: ${m}`); };
  const fields = (o, at, required, optional = []) => {
    if (!isObj(o)) { bad(at, 'must be an object'); return false; }
    for (const k of required) if (!(k in o)) bad(`${at}.${k}`, 'is required');
    for (const k of Object.keys(o)) if (!required.includes(k) && !optional.includes(k)) bad(`${at}.${k}`, 'is not a field of this schema');
    return true;
  };
  const id = (v, at) => { if (typeof v !== 'string' || !ID.test(v)) bad(at, 'must be lower-case words, hyphens and dots (no terminology code in an id)'); };
  const ver = (v, at) => { if (typeof v !== 'string' || !VERSION.test(v)) bad(at, 'must be MAJOR.MINOR.PATCH'); };

  if (!fields(p, 'pack', ['format', 'id', 'version', 'name', 'summary', 'status', 'dependsOn', 'governance', 'parts', 'synthetic'])) return { ok: false, errors };
  if (p.format !== FORMAT) bad('pack.format', `must be "${FORMAT}"`);
  id(p.id, 'pack.id'); ver(p.version, 'pack.version');
  if (!isText(p.name, 200)) bad('pack.name', 'must be non-empty text'); if (!isText(p.summary)) bad('pack.summary', 'must be non-empty text');
  if (!STATUSES.includes(p.status)) bad('pack.status', `must be one of: ${STATUSES.join(', ')}`);

  if (!Array.isArray(p.dependsOn)) bad('pack.dependsOn', 'must be a list (empty when none)');
  else { const seen = new Set(); p.dependsOn.forEach((d, i) => {
    const at = `pack.dependsOn[${i}]`;
    if (!fields(d, at, ['pack', 'version'])) return;
    id(d.pack, `${at}.pack`); ver(d.version, `${at}.version`);
    if (d.pack === p.id) bad(at, 'a pack cannot depend on itself');
    if (seen.has(d.pack)) bad(at, 'is listed twice'); else seen.add(d.pack);
  }); }

  if (fields(p.governance, 'pack.governance', ['provenance', 'license'], ['reviewer', 'reviewedOn'])) {
    const g = p.governance;
    if (!isText(g.provenance)) bad('pack.governance.provenance', 'must be non-empty text');
    if (!isText(g.license, 200)) bad('pack.governance.license', 'must be non-empty text');
    const needs = ['reviewed', 'published'].includes(p.status);
    if (p.status === 'draft' && ('reviewer' in g || 'reviewedOn' in g)) bad('pack.governance', 'a draft pack has no reviewer or reviewedOn');
    if (needs && !isText(g.reviewer, 200)) bad('pack.governance.reviewer', 'a reviewed or published pack names its reviewer');
    if (needs && !(typeof g.reviewedOn === 'string' && DATE.test(g.reviewedOn))) bad('pack.governance.reviewedOn', 'a reviewed or published pack gives the date as YYYY-MM-DD');
  }

  if (fields(p.parts, 'pack.parts', PARTS)) {
    const key = new Set();
    for (const list of PARTS) {
      const L = p.parts[list], at = `pack.parts.${list}`;
      if (!Array.isArray(L)) { bad(at, 'must be a list (empty only if governance.provenance says why)'); continue; }
      L.forEach((x, i) => {
        const a = `${at}[${i}]`;
        if (!fields(x, a, ['id', 'version', 'checksum'])) return;
        id(x.id, `${a}.id`);
        if (typeof x.version !== 'string' || !(PART_VERSION.test(x.version) || (list === 'forms' && FORM_VERSION.test(x.version)))) bad(`${a}.version`, list === 'forms' ? 'must be MAJOR.MINOR.PATCH, "unversioned", or the whole number of a released VCF form' : 'must be MAJOR.MINOR.PATCH, or "unversioned" for a file that carries no version');
        if (typeof x.checksum !== 'string' || !SHA.test(x.checksum)) bad(`${a}.checksum`, 'must be sha256:<64 hex characters>');
        const k = `${list}|${x.id}`; if (key.has(k)) bad(a, 'is listed twice'); else key.add(k);
      });
    }
    // the generator rule: some part must be able to carry one
    if (GENERATOR_CARRIERS.every(l => !Array.isArray(p.parts[l]) || !p.parts[l].length))
      bad('pack.parts', `a pack needs a synthetic data generator: list at least one of ${GENERATOR_CARRIERS.join(' or ')} (the part that carries the \`generator\` block)`);
  }

  if (fields(p.synthetic, 'pack.synthetic', ['rules'])) {
    const r = p.synthetic.rules;
    if (typeof r !== 'string' || !/^cases\/[a-z0-9][a-z0-9.-]*\.json$/.test(r)) bad('pack.synthetic.rules', 'must be a file under cases/ (for example cases/rules.json)');
  }
  return { ok: errors.length === 0, errors };
}

function sample() {
  const sha = c => 'sha256:' + c.repeat(64);
  return {
    format: FORMAT, id: 'ckd', version: '0.1.0', name: 'Chronic kidney disease', summary: 'Demo pack: staging, kidney drugs and a synthetic data generator.', status: 'draft', dependsOn: [],
    governance: { provenance: 'Demo parts copied from the Case and Cohort apps; not reviewed.', license: 'CC0-1.0' },
    parts: { relations: [], forms: [], pathways: [{ id: 'ckd', version: '0.1.0', checksum: sha('a') }], caseProfiles: [{ id: 'ckd', version: '0.1.0', checksum: sha('b') }],
      caseModules: [], cohortModules: [{ id: 'ckd', version: '0.1.0', checksum: sha('c') }], elements: [] },
    synthetic: { rules: 'cases/rules.json' }
  };
}

function selftest() {
  const errs = f => { const x = sample(); f(x); return validatePack(x).errors.join(' | '); };
  const has = (re, f) => { if (!re.test(errs(f))) throw new Error(`expected /${re.source}/ in: ${errs(f)}`); };
  const cases = [
    ['a good manifest passes', () => { const r = validatePack(sample()); if (!r.ok) throw new Error(r.errors.join('; ')); }],
    ['an unknown field is refused', () => has(/pack\.colour: is not a field/, x => { x.colour = 'red'; })],
    ['a missing field is named', () => has(/pack\.synthetic: is required/, x => { delete x.synthetic; })],
    ['format, id and version are checked', () => { has(/pack\.format/, x => { x.format = 'x'; }); has(/pack\.id/, x => { x.id = 'Ckd_1'; }); has(/pack\.version/, x => { x.version = '1.0'; }); }],
    ['a pack without a generator carrier is refused', () => has(/needs a synthetic data generator/, x => { x.parts.cohortModules = []; x.parts.caseProfiles = []; })],
    ['either carrier is enough', () => { const x = sample(); x.parts.cohortModules = []; if (!validatePack(x).ok) throw new Error('case profile alone should pass'); }],
    ['a part needs id, exact version and checksum', () => { has(/checksum.*sha256/, x => { x.parts.pathways[0].checksum = 'abc'; }); has(/version/, x => { x.parts.pathways[0].version = '^1.0.0'; }); }],
    ['a released VCF form may carry a whole-number version, no other list may', () => { const x = sample(); x.parts.forms = [{ id: 'blood-pressure', version: '1', checksum: x.parts.pathways[0].checksum }]; if (!validatePack(x).ok) throw new Error('form version 1 should pass'); has(/forms\[0\]\.version/, y => { y.parts.forms = [{ id: 'blood-pressure', version: 'v1', checksum: y.parts.pathways[0].checksum }]; }); has(/pathways\[0\]\.version/, y => { y.parts.pathways[0].version = '1'; }); }],
    ['a part list is required, even when empty', () => has(/parts\.forms: must be a list/, x => { delete x.parts.forms; }) ],
    ['a part listed twice is refused', () => has(/listed twice/, x => { x.parts.pathways.push({ ...x.parts.pathways[0] }); })],
    ['a draft pack has no reviewer', () => has(/draft pack has no reviewer/, x => { x.governance.reviewer = 'A'; })],
    ['a reviewed pack names a reviewer and a date', () => { has(/names its reviewer/, x => { x.status = 'reviewed'; }); has(/reviewedOn/, x => { x.status = 'reviewed'; x.governance.reviewer = 'A'; }); }],
    ['dependsOn: exact versions, no self, no repeat', () => { has(/dependsOn\[0\]\.version/, x => { x.dependsOn = [{ pack: 'core', version: '>=1' }]; }); has(/depend on itself/, x => { x.dependsOn = [{ pack: 'ckd', version: '0.1.0' }]; }); has(/listed twice/, x => { x.dependsOn = [{ pack: 'core', version: '0.1.0' }, { pack: 'core', version: '0.1.0' }]; }); }],
    ['synthetic rules must sit under cases/', () => has(/cases\//, x => { x.synthetic.rules = '../rules.json'; })],
    ['every fault is listed, not just the first', () => { const e = validatePack({ ...sample(), id: 'A', version: 'x', status: 'nope' }).errors; if (e.length < 3) throw new Error(String(e.length)); }]
  ];
  let failed = 0;
  for (const [name, fn] of cases) { try { fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}: ${e.message}`); } }
  return failed;
}

module.exports = { FORMAT, STATUSES, PARTS, GENERATOR_CARRIERS, validatePack, sample, selftest };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.includes('--selftest')) process.exit(selftest() ? 1 : 0);
  let bad = 0;
  for (const f of args) { const r = validatePack(JSON.parse(fs.readFileSync(f, 'utf8'))); console.log(r.ok ? `ok   ${f}` : `FAIL ${f}\n  ${r.errors.join('\n  ')}`); if (!r.ok) bad++; }
  process.exit(bad ? 1 : 0);
}
