'use strict';
// Encyclopedia element, chunk 1.1 (ENCYCLOPEDIA_PLAN.md section 4, decisions D5 and D7, docs/CONVENTIONS.md). Pure, no dependencies.
//   validateElement(object) -> { ok, errors: ["path: what is wrong"] }
// Bindings (1.2) and crosswalks (1.3) are not part of the schema yet, so those fields are refused.
// Run:  node scripts/element-schema.js <element.json> [...]

const fs = require('fs');

const FORMAT = 'vibe-encyclopedia-element/1';
const TYPE = 'encyclopedia-element';
const KINDS = ['observation', 'condition', 'procedure', 'medication', 'derived', 'composite'];
const STATUSES = ['draft', 'reviewed', 'published', 'deprecated'];
const VALUE_TYPES = ['quantity', 'coded', 'boolean', 'text', 'date-time'];
const CONTEXT_NEEDS = ['measurement-time', 'method', 'body-site'];
const SYSTEMS = { snomed: 'http://snomed.info/sct', loinc: 'http://loinc.org', rxnorm: 'http://www.nlm.nih.gov/research/umls/rxnorm' };
const ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
const VERSION = /^\d+\.\d+\.\d+$/;

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = v => typeof v === 'string' && v.trim() !== '' && v.length <= 1000;

function validateElement(el) {
  const errors = [];
  const bad = (at, m) => { errors.push(`${at}: ${m}`); };
  const fields = (o, at, required, optional = []) => {
    if (!isObj(o)) { bad(at, 'must be an object'); return false; }
    for (const k of required) if (!(k in o)) bad(`${at}.${k}`, 'is required');
    for (const k of Object.keys(o)) if (!required.includes(k) && !optional.includes(k)) bad(`${at}.${k}`, 'is not a field of this schema');
    return true;
  };
  const text = (v, at) => { if (!isText(v)) bad(at, 'must be non-empty text'); };
  const oneOf = (v, list, at) => { if (!list.includes(v)) bad(at, `must be one of: ${list.join(', ')}`); };

  if (!fields(el, 'element', ['format', 'type', 'id', 'version', 'name', 'definition', 'kind', 'status', 'anchor', 'governance'], ['value', 'dependencies'])) return { ok: false, errors };
  if (el.format !== FORMAT) bad('element.format', `must be "${FORMAT}"`);
  if (el.type !== TYPE) bad('element.type', `must be "${TYPE}"`);
  if (typeof el.id !== 'string' || !ID.test(el.id) || /\d{5,}/.test(el.id)) bad('element.id', 'must be lower-case words with hyphens and dots, and carry no terminology code (D5)');
  if (typeof el.version !== 'string' || !VERSION.test(el.version)) bad('element.version', 'must be MAJOR.MINOR.PATCH');
  text(el.name, 'element.name');
  text(el.definition, 'element.definition');
  oneOf(el.kind, KINDS, 'element.kind');
  oneOf(el.status, STATUSES, 'element.status');

  const v = el.value;
  if (v !== undefined && fields(v, 'element.value', ['valueType'], ['unit', 'plausibleRange', 'allowedValues'])) {
    oneOf(v.valueType, VALUE_TYPES, 'element.value.valueType');
    if (v.valueType === 'quantity') text(v.unit, 'element.value.unit');
    else if ('unit' in v || 'plausibleRange' in v) bad('element.value', 'unit and plausibleRange are for quantities only');
    const r = v.plausibleRange;
    if (r !== undefined && !(isObj(r) && Number.isFinite(r.low) && Number.isFinite(r.high) && r.low < r.high)) bad('element.value.plausibleRange', 'needs numbers low < high');
    if (v.valueType === 'coded' && !(Array.isArray(v.allowedValues) && v.allowedValues.length && v.allowedValues.every(isText))) bad('element.value.allowedValues', 'a coded value lists its allowed values');
  }

  const a = el.anchor;
  if (fields(a, 'element.anchor', ['codes'], ['fhirResource', 'fhirPath'])) {
    if ('fhirResource' in a) text(a.fhirResource, 'element.anchor.fhirResource');
    if ('fhirPath' in a) text(a.fhirPath, 'element.anchor.fhirPath');
    if (!Array.isArray(a.codes)) bad('element.anchor.codes', 'must be a list');
    else {
      if (!a.codes.length && !['derived', 'composite'].includes(el.kind)) bad('element.anchor.codes', 'only a derived or composite element may have no code');
      a.codes.forEach((c, i) => {
        const at = `element.anchor.codes[${i}]`;
        if (!fields(c, at, ['system', 'code', 'version'])) return;
        oneOf(c.system, Object.values(SYSTEMS), `${at}.system`);   // ICD and local codes are crosswalks only (D3)
        if (typeof c.code !== 'string' || !/^[^\s|]{1,64}$/.test(c.code)) bad(`${at}.code`, 'must be a code without spaces');
        text(c.version, `${at}.version`);
      });
    }
  }

  if (el.dependencies !== undefined) {
    if (!Array.isArray(el.dependencies)) bad('element.dependencies', 'must be a list');
    else el.dependencies.forEach((d, i) => {
      const at = `element.dependencies[${i}]`;
      if (isObj(d) && d.kind === 'element') {
        fields(d, at, ['kind', 'id', 'version']);
        if (typeof d.id !== 'string' || !ID.test(d.id) || d.id === el.id) bad(`${at}.id`, 'must be the id of another element');
        if (typeof d.version !== 'string' || !VERSION.test(d.version)) bad(`${at}.version`, 'must be an exact version');
      } else if (fields(d, at, ['kind', 'note'])) {
        oneOf(d.kind, [...CONTEXT_NEEDS, 'element'], `${at}.kind`);
        text(d.note, `${at}.note`);
      }
    });
  }

  const g = el.governance;
  if (fields(g, 'element.governance', ['provenance', 'license'], ['reviewer'])) {
    text(g.provenance, 'element.governance.provenance');
    text(g.license, 'element.governance.license');
    const needsReviewer = ['reviewed', 'published'].includes(el.status) || /^[1-9]/.test(el.version);
    if (needsReviewer && !isText(g.reviewer)) bad('element.governance.reviewer', 'a reviewed or published element, or 1.0.0 and later, names its reviewer');
    if (el.status === 'draft' && 'reviewer' in g) bad('element.governance.reviewer', 'a draft has no reviewer');
  }
  return { ok: errors.length === 0, errors };
}

module.exports = { FORMAT, TYPE, KINDS, STATUSES, SYSTEMS, validateElement };

if (require.main === module) {
  const files = process.argv.slice(2);
  if (!files.length) { console.error('Usage: node scripts/element-schema.js <element.json> [...]'); process.exit(2); }
  let failed = 0;
  for (const file of files) {
    let result;
    try { result = validateElement(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch (e) { result = { ok: false, errors: [e.message] }; }
    console.log(`${result.ok ? 'ok  ' : 'FAIL'} ${file}`);
    for (const e of result.errors) console.log(`     ${e}`);
    if (!result.ok) failed++;
  }
  process.exit(failed ? 1 : 0);
}
