'use strict';
// Encyclopedia chunk 4.3, second half (S7.05c2): CQL library records. Pure, no dependencies, no network, no CQL translator.
//   validateCqlLibrary(object) -> { ok, errors }                     shape of the record alone
//   checkCqlAgainstElements(record, elements) -> [problem]           the CQL text read against the elements it depends on
// A record holds CQL source text as DATA, with the elements it depends on. Static checks only, by reading the text (comments removed):
//   the `library` header names the record's `libraryName` and `version`; `include` is not supported yet;
//   every `codesystem` is SNOMED CT, LOINC or RxNorm (ICD-10 is a crosswalk and never a primary code, D3);
//   every `code` is declared from a declared codesystem and is an anchor code of a listed element; every listed element has a code used.
// NOT checked, and never claimed: that the CQL compiles or runs. That needs the CQL-to-ELM translator (Java). `compiled` is always "not-checked".
// Run:  node scripts/cql-schema.js <file.json> [...]
// PROTOTYPE. Synthetic data only. Not for clinical use.
const fs = require('fs');

const FORMAT = 'vibe-encyclopedia-cql-library/1';
const TYPE = 'cql-library';
const STATUSES = ['draft', 'reviewed', 'published', 'deprecated'];
const SYSTEMS = ['http://snomed.info/sct', 'http://loinc.org', 'http://www.nlm.nih.gov/research/umls/rxnorm'];
const ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const LIB_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,60}$/;
const MAX_SOURCE = 20000;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = v => typeof v === 'string' && v.trim() !== '' && v.length <= 1000;

function validateCqlLibrary(r) {
  const errors = [];
  const bad = (at, m) => { errors.push(`${at}: ${m}`); };
  const fields = (o, at, required, optional = []) => {
    if (!isObj(o)) { bad(at, 'must be an object'); return false; }
    for (const k of required) if (!(k in o)) bad(`${at}.${k}`, 'is required');
    for (const k of Object.keys(o)) if (!required.includes(k) && !optional.includes(k)) bad(`${at}.${k}`, 'is not a field of this schema');
    return true;
  };
  const text = (v, at) => { if (!isText(v)) bad(at, 'must be non-empty text'); };
  if (!fields(r, 'library', ['format', 'type', 'id', 'version', 'name', 'status', 'libraryName', 'language', 'compiled', 'dependencies', 'source', 'governance'], ['description'])) return { ok: false, errors };
  if (r.format !== FORMAT) bad('library.format', `must be "${FORMAT}"`);
  if (r.type !== TYPE) bad('library.type', `must be "${TYPE}"`);
  if (typeof r.id !== 'string' || !ID.test(r.id)) bad('library.id', 'must match the id pattern in docs/CONVENTIONS.md section 2');
  if (typeof r.version !== 'string' || !VERSION.test(r.version)) bad('library.version', 'must be MAJOR.MINOR.PATCH');
  if (!STATUSES.includes(r.status)) bad('library.status', `must be one of: ${STATUSES.join(', ')}`);
  text(r.name, 'library.name');
  if (r.description !== undefined) text(r.description, 'library.description');
  if (typeof r.libraryName !== 'string' || !LIB_NAME.test(r.libraryName)) bad('library.libraryName', 'must be a CQL identifier');
  if (r.language !== 'cql') bad('library.language', 'must be "cql"');
  if (r.compiled !== 'not-checked') bad('library.compiled', 'must be "not-checked": nothing here compiles CQL, so a compiled claim cannot be made');
  if (typeof r.source !== 'string' || r.source.trim() === '') bad('library.source', 'must be the CQL text');
  else if (r.source.length > MAX_SOURCE) bad('library.source', `must be at most ${MAX_SOURCE} characters`);
  const seen = new Set();
  if (!Array.isArray(r.dependencies) || r.dependencies.length === 0) bad('library.dependencies', 'must list at least one element');
  else r.dependencies.forEach((d, i) => {
    const at = `library.dependencies[${i}]`;
    if (!fields(d, at, ['kind', 'id', 'version'])) return;
    if (d.kind !== 'element') bad(`${at}.kind`, 'must be "element"');
    if (typeof d.id !== 'string' || !ID.test(d.id)) bad(`${at}.id`, 'must be an element id');
    if (typeof d.version !== 'string' || !VERSION.test(d.version)) bad(`${at}.version`, 'must be an exact MAJOR.MINOR.PATCH');
    if (seen.has(d.id)) bad(at, `element ${d.id} is listed twice`);
    seen.add(d.id);
  });
  if (fields(r.governance, 'library.governance', ['provenance', 'license'], ['reviewStatus', 'reviewer'])) {
    text(r.governance.provenance, 'library.governance.provenance'); text(r.governance.license, 'library.governance.license');
    const rs = r.governance.reviewStatus === undefined ? 'draft' : r.governance.reviewStatus;
    if (!['draft', 'reviewed'].includes(rs)) bad('library.governance.reviewStatus', 'must be draft or reviewed');
    if (rs === 'reviewed') text(r.governance.reviewer, 'library.governance.reviewer');
    else if (r.governance.reviewer !== undefined) bad('library.governance.reviewer', 'only a reviewed library has a reviewer');
    if (r.status === 'reviewed' && rs !== 'reviewed') bad('library.status', 'a reviewed status needs governance.reviewStatus "reviewed"');
  }
  return { ok: errors.length === 0, errors };
}

// Comments are removed, but not inside a string: 'http://snomed.info/sct' contains //.
const stripComments = s => s.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, m => (m[0] === "'" || m[0] === '"' ? m : ' '));

function checkCqlAgainstElements(r, elements) {
  const problems = [], at = r.id;
  const src = stripComments(typeof r.source === 'string' ? r.source : '');
  const head = /^\s*library\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s+version\s+'([^']*)')?/.exec(src);
  if (!head) problems.push(`${at}: the CQL text has no "library" header`);
  else {
    if (head[1] !== r.libraryName) problems.push(`${at}: the header names library ${head[1]}, the record says ${r.libraryName}`);
    if (head[2] !== r.version) problems.push(`${at}: the header version is ${head[2] === undefined ? 'missing' : head[2]}, the record version is ${r.version}`);
  }
  if (/^\s*include\s/m.test(src)) problems.push(`${at}: "include" is not supported yet (a library may not depend on another library)`);

  const systems = new Map(); // alias -> uri
  for (const m of src.matchAll(/codesystem\s+"([^"]+)"\s*:\s*'([^']+)'/g)) {
    systems.set(m[1], m[2]);
    if (!SYSTEMS.includes(m[2])) problems.push(`${at}: codesystem "${m[1]}" is ${m[2]}; only SNOMED CT, LOINC and RxNorm may be used (ICD-10 is a crosswalk, never a primary code)`);
  }
  const by = new Map((elements || []).map(e => [`${e.id}@${e.version}`, e]));
  const anchors = new Map(); // "uri|code" -> element id
  const have = [];
  for (const d of r.dependencies || []) {
    const e = by.get(`${d.id}@${d.version}`);
    if (!e) { problems.push(`${at}: element ${d.id} ${d.version} not found`); continue; }
    have.push(e.id);
    for (const c of (e.anchor && e.anchor.codes) || []) anchors.set(`${c.system}|${c.code}`, e.id);
  }
  const usedBy = new Set();
  for (const m of src.matchAll(/\bcode\s+"([^"]+)"\s*:\s*'([^']+)'\s+from\s+"([^"]+)"/g)) {
    const uri = systems.get(m[3]);
    if (!uri) { problems.push(`${at}: code "${m[1]}" is from "${m[3]}", which is not a declared codesystem`); continue; }
    const el = anchors.get(`${uri}|${m[2]}`);
    if (!el) problems.push(`${at}: code "${m[1]}" (${m[2]}) is not an anchor code of any listed element`);
    else usedBy.add(el);
  }
  for (const id of have) if (!usedBy.has(id)) problems.push(`${at}: element ${id} is listed but none of its codes is used in the CQL`);
  return problems;
}

module.exports = { validateCqlLibrary, checkCqlAgainstElements, FORMAT, TYPE };

if (require.main === module) {
  let failed = 0;
  for (const file of process.argv.slice(2)) {
    const r = validateCqlLibrary(JSON.parse(fs.readFileSync(file, 'utf8')));
    if (!r.ok) { failed++; for (const e of r.errors) console.error(`${file}: ${e}`); } else console.log(`${file}: ok`);
  }
  process.exit(failed ? 1 : 0);
}
