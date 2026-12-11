#!/usr/bin/env node
'use strict';
// Encyclopedia chunk 7.4 (field-mapping tool, S7.09a): an EMR lists its own fields with the codes it already holds; the tool says which encyclopedia element
// each field maps to. By code only (resolve-inbound.js), no LLM, no network, no patient data. A field's name or label is NEVER used to guess an element.
// PROTOTYPE. Synthetic data only. Not for clinical use.
//   mapFields(elements, fields, opts) -> { format, fields: [...], totals }
//   input fields: [{ field: "lab.hba1c", codes: [{ system, code }] }]   (`field` is the EMR's own name; the codes are what that field already carries)
//   per field: { field, status, element, via, draft, reason?, matches? }
//     status "mapped"     every code that resolves points to the same one element (element, via anchor|crosswalk, draft)
//            "ambiguous"  one code matches several elements, or the codes point to different ones: all are listed in `matches`, none is chosen
//            "unmapped"   no code resolves (reason: no-codes, unknown-system, bad-code or no-match); the EMR must add a code or leave the field out
//   opts.reviewedOnly  ignore draft crosswalks and draft elements, as resolve-inbound does
// The result is a proposal for a person to review; nothing is written back anywhere.
//   node scripts/field-mapping.js <fields.json> [--reviewed-only]     fields.json is the array above or { fields: [...] }
const { resolveCode } = require('./resolve-inbound');

const FORMAT = 'vibe-field-map/1';

function mapField(elements, f, opts) {
  const field = f && typeof f.field === 'string' ? f.field : null;
  const base = { field, status: 'unmapped', element: null };
  if (!field || !field.trim()) return { ...base, reason: 'no-field-name' };
  const codes = Array.isArray(f.codes) ? f.codes : [];
  if (!codes.length) return { ...base, reason: 'no-codes' };
  const results = codes.map(c => resolveCode(elements, c, opts));
  const hits = results.filter(r => r.matches.length);
  if (!hits.length) return { ...base, reason: (results.find(r => r.reason !== 'no-match') || { reason: 'no-match' }).reason };
  const byElement = new Map();
  for (const r of hits) for (const m of r.matches) {
    const cur = byElement.get(m.element) || { element: m.element, via: m.via, draft: m.draft };
    if (m.via === 'anchor') cur.via = 'anchor';
    cur.draft = cur.draft && m.draft;       // draft only if every route to it is draft
    byElement.set(m.element, cur);
  }
  const list = [...byElement.values()].sort((a, b) => a.element.localeCompare(b.element));
  if (list.length === 1) return { field, status: 'mapped', element: list[0].element, via: list[0].via, draft: list[0].draft };
  return { ...base, status: 'ambiguous', matches: list };
}

function mapFields(elements, fields, opts = {}) {
  const out = (Array.isArray(fields) ? fields : []).map(f => mapField(elements, f, opts));
  const seen = new Map();
  for (const o of out) if (o.status === 'mapped') seen.set(o.element, (seen.get(o.element) || 0) + 1);
  for (const o of out) if (o.status === 'mapped' && seen.get(o.element) > 1) o.sharedElement = true;   // two fields of the EMR map to one element: said, not merged
  const totals = { fields: out.length, mapped: 0, ambiguous: 0, unmapped: 0 };
  for (const o of out) totals[o.status]++;
  return { format: FORMAT, fields: out, totals };
}

module.exports = { mapFields, mapField, FORMAT };

if (require.main === module) {
  const args = process.argv.slice(2), file = args.find(a => !a.startsWith('--'));
  if (!file) { console.error('Usage: node scripts/field-mapping.js <fields.json> [--reviewed-only]'); process.exit(2); }
  let input;
  try { input = JSON.parse(require('fs').readFileSync(file, 'utf8')); } catch (e) { console.error(`cannot read ${file}: ${e.message}`); process.exit(2); }
  const { load } = require('./graph-queries');
  const res = mapFields(load().elements, Array.isArray(input) ? input : input && input.fields, { reviewedOnly: args.includes('--reviewed-only') });
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.totals.unmapped || res.totals.ambiguous ? 1 : 0);
}
