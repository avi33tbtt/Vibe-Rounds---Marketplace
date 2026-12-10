'use strict';
// Encyclopedia chunk 2.4: outbound resolver, an element -> its codes and its FHIR representation for a consumer.
// By id only, no LLM, no network, no patient data. PROTOTYPE. Synthetic data only. Not for clinical use.
//   resolveElement(elements, id, opts) -> { found, id, ... }
//     codes:   [{ system, code, role: "primary" (anchor) | "crosswalk", version | mapType + reviewStatus + sourceVersion, draft }]
//     fhir:    a DEFINITION, not a resource (D7): { resource, codePath, valuePath, coding: [{ system, code }], value: { fhirType, unit } } or null
//     missing: requested systems (opts.systems) for which the element has no code. Missing is shown as missing, never filled in.
//   opts.systems       only codes of these systems (snomed, loinc, rxnorm, icd-10 or a URI); the rest are not returned
//   opts.reviewedOnly  leave out draft crosswalks (a draft element is still returned, labelled draft)
// `fhir.coding` holds the primary (anchor) codes only: ICD-10 and local codes are crosswalks and never the coded value of a record (D3).
//   node scripts/resolve-outbound.js <element id> [--systems snomed,icd-10] [--reviewed-only]
const { systemUri } = require('./resolve-inbound');

const CODE_PATH = { Observation: 'Observation.code', Condition: 'Condition.code', Procedure: 'Procedure.code' };
const FHIR_TYPE = { quantity: 'Quantity', coded: 'CodeableConcept', boolean: 'boolean', text: 'string', 'date-time': 'dateTime' };

function resolveElement(elements, id, opts = {}) {
  const el = (Array.isArray(elements) ? elements : []).find(e => e && e.id === id);
  if (!el) return { found: false, id: id ?? null, codes: [], fhir: null, missing: [] };
  let wanted = null;
  if (opts.systems !== undefined) {
    wanted = [];
    for (const s of [].concat(opts.systems)) {
      const u = systemUri(s);
      if (!u) return { found: true, id, error: 'unknown-system', system: s, codes: [], fhir: null, missing: [] };
      wanted.push(u);
    }
  }
  const keep = c => !wanted || wanted.includes(c.system);
  const anchor = (el.anchor && Array.isArray(el.anchor.codes) ? el.anchor.codes : []);
  const primary = anchor.map(c => ({ system: c.system, code: c.code, role: 'primary', version: c.version ?? null, draft: el.status === 'draft' }));
  const cross = (Array.isArray(el.crosswalks) ? el.crosswalks : [])
    .filter(x => !(opts.reviewedOnly && x.reviewStatus !== 'reviewed'))
    .map(x => ({ system: x.system, code: x.code, role: 'crosswalk', mapType: x.mapType, reviewStatus: x.reviewStatus, sourceVersion: x.sourceVersion, draft: x.reviewStatus === 'draft' || el.status === 'draft' }));
  const codes = [...primary, ...cross].filter(keep);
  const missing = wanted ? wanted.filter(u => !codes.some(c => c.system === u)) : [];

  let fhir = null;
  const a = el.anchor;
  if (a && a.fhirResource) {
    const v = el.value;
    fhir = {
      resource: a.fhirResource,
      codePath: CODE_PATH[a.fhirResource] || null,
      valuePath: a.fhirPath || null,
      coding: primary.map(c => ({ system: c.system, code: c.code })).filter(keep),
      value: v ? { fhirType: FHIR_TYPE[v.valueType] || null, ...(v.unit ? { unit: v.unit } : {}) } : null,
    };
  }
  return {
    found: true, id, name: el.name, kind: el.kind, status: el.status, draft: el.status === 'draft',
    codes, fhir, missing,
    ...(fhir ? {} : { reason: el.kind === 'composite' ? 'composite: no anchor, so no FHIR representation' : 'no anchor' }),
  };
}

module.exports = { resolveElement };

if (require.main === module) {
  const args = process.argv.slice(2), opts = {};
  const si = args.indexOf('--systems');
  if (si >= 0) { opts.systems = (args[si + 1] || '').split(',').filter(Boolean); args.splice(si, 2); }
  const ri = args.indexOf('--reviewed-only');
  if (ri >= 0) { opts.reviewedOnly = true; args.splice(ri, 1); }
  if (args.length !== 1) { console.error('Usage: node scripts/resolve-outbound.js <element id> [--systems snomed,icd-10] [--reviewed-only]'); process.exit(2); }
  const { load } = require('./graph-queries');
  console.log(JSON.stringify(resolveElement(load().elements, args[0], opts), null, 2));
}
