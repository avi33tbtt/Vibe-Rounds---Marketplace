#!/usr/bin/env node
'use strict';
// Encyclopedia chunk 2.5: mapping coverage report, mapped vs unmapped by element and by system.
// By code only, no LLM, no network, no patient data. PROTOTYPE. Synthetic data only. Not for clinical use.
//   mappingCoverage(elements) -> { elements: [...], bySystem: {...}, totals: {...} }
// Per element:
//   state  "mapped"          has an anchor code in the system its kind expects (condition SNOMED CT, observation LOINC, medication RxNorm)
//          "wrong-system"    has anchor codes, none in the expected system
//          "unmapped"        a codeable kind (condition, observation, medication, procedure...) with no anchor code
//          "composite"       a composite has no code of its own, so it is not counted as unmapped
//   anchorSystems / crosswalkSystems   short names of the systems used
//   gaps   plain notes: "no-icd-crosswalk" (condition with an anchor but no ICD-10 crosswalk), "draft-crosswalks-only"
//   draft  true when the element or all of its mapping is draft (nothing here is reviewed content)
// Per system: elements with an anchor code, elements with a crosswalk, and the elements of the kinds that expect it that lack one.
// Missing is shown as missing, never filled in.
//   node scripts/mapping-coverage.js [--json] [--strict]    --strict: exit 1 when an element is unmapped or wrong-system
const { systemUri, SYSTEMS } = require('./resolve-inbound');

const EXPECTED = { condition: 'snomed', observation: 'loinc', medication: 'rxnorm' };
const SHORT = Object.fromEntries(Object.entries(SYSTEMS).map(([k, v]) => [v, k]));
const short = u => SHORT[u] || `other:${u}`;

function mappingCoverage(elements) {
  const list = Array.isArray(elements) ? elements.filter(e => e && e.id) : [];
  const bySystem = {};
  for (const k of Object.keys(SYSTEMS)) bySystem[k] = { anchored: [], crosswalked: [], expected: [], missing: [] };
  const rows = [];
  for (const e of list) {
    const anchor = (e.anchor && Array.isArray(e.anchor.codes) ? e.anchor.codes : []);
    const cross = Array.isArray(e.crosswalks) ? e.crosswalks : [];
    const aSys = [...new Set(anchor.map(c => short(c.system)))].sort();
    const xSys = [...new Set(cross.map(c => short(c.system)))].sort();
    const want = EXPECTED[e.kind] || null;
    let state;
    if (e.kind === 'composite') state = 'composite';
    else if (!anchor.length) state = 'unmapped';
    else if (want && !aSys.includes(want)) state = 'wrong-system';
    else state = 'mapped';
    const gaps = [];
    if (e.kind === 'condition' && anchor.length && !xSys.includes('icd-10')) gaps.push('no-icd-crosswalk');
    if (cross.length && cross.every(x => x.reviewStatus === 'draft')) gaps.push('draft-crosswalks-only');
    rows.push({ id: e.id, kind: e.kind, state, expectedSystem: want, anchorSystems: aSys, crosswalkSystems: xSys, gaps, draft: e.status === 'draft' });
    for (const s of aSys) if (bySystem[s]) bySystem[s].anchored.push(e.id);
    for (const s of xSys) if (bySystem[s]) bySystem[s].crosswalked.push(e.id);
    if (want) {
      bySystem[want].expected.push(e.id);
      if (!aSys.includes(want)) bySystem[want].missing.push(e.id);
    }
  }
  const count = s => rows.filter(r => r.state === s).length;
  const totals = { elements: rows.length, mapped: count('mapped'), wrongSystem: count('wrong-system'), unmapped: count('unmapped'), composite: count('composite'), allDraft: rows.every(r => r.draft) };
  return { elements: rows, bySystem, totals };
}

function format(rep) {
  const t = rep.totals, out = [];
  out.push(`Mapping coverage (draft content, nothing reviewed unless stated): ${t.elements} elements, ${t.mapped} mapped, ${t.unmapped} unmapped, ${t.wrongSystem} wrong system, ${t.composite} composite (no code of their own)`);
  out.push('', 'By element:');
  for (const r of rep.elements) out.push(`  ${r.state.padEnd(12)} ${r.id} (${r.kind}${r.draft ? ', draft' : ''}) anchor: ${r.anchorSystems.join(', ') || 'none'}; crosswalk: ${r.crosswalkSystems.join(', ') || 'none'}${r.gaps.length ? '; ' + r.gaps.join(', ') : ''}`);
  out.push('', 'By system (anchored / crosswalked / expected but missing):');
  for (const [k, v] of Object.entries(rep.bySystem)) out.push(`  ${k.padEnd(7)} ${v.anchored.length} / ${v.crosswalked.length} / ${v.missing.length}${v.missing.length ? ' (' + v.missing.join(', ') + ')' : ''}`);
  return out.join('\n');
}

module.exports = { mappingCoverage, format, EXPECTED };

if (require.main === module) {
  const args = process.argv.slice(2);
  const { load } = require('./graph-queries');
  const rep = mappingCoverage(load().elements);
  console.log(args.includes('--json') ? JSON.stringify(rep, null, 2) : format(rep));
  if (args.includes('--strict') && (rep.totals.unmapped || rep.totals.wrongSystem)) process.exit(1);
}
