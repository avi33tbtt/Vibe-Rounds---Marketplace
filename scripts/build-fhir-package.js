'use strict';
// Encyclopedia chunk 5.2 (parts 1 to 3: elements, trajectories, libraries and measures): FHIR package projection. PROTOTYPE. Synthetic data only. Not for clinical use.
// Generated from the native source (D7): definitions and bindings only. No patient resources, no Questionnaire (plan 5.2). Never hand-edited.
//   encyclopedia/projections/fhir/package.json
//     observationDefinitions  one FHIR R4 ObservationDefinition per observation element (anchor code, permitted data type, UCUM unit). R4 has no status on it,
//                             so the element's status (draft stays draft) is a meta tag
//     valueSets               one ValueSet per element that has anchor codes (the anchor codes only: ICD-10 and local codes are crosswalks, never bound; D3)
//     codeSystemReferences    the code systems used, by URI only; no code system content is held (licences)
//     skipped                 elements with no FHIR form, with the reason (composites have no anchor)
//     planDefinitions         (part 2, S7.06c) one PlanDefinition per trajectory: an `entry` action (the label stays: suggestion or indication-for-assessment, never a finding),
//                             then one action per step in order; elements become input DataRequirements bound to the element's ValueSet; forms become documentation (RelatedArtifact)
//                             references (urn, no Questionnaire); dueWithinHours becomes relatedAction offsetRange from the step before
//     libraries               (part 3, S7.06d) one Library per CQL library: the CQL text carried as is (base64, text/cql), elements as dataRequirement; NOT compiled or checked
//     measures                (part 3) one Measure per analytics spec: description, kind, inputs as references; no population criteria and no CQL invented
// Draft stays visible: a draft element gives status "draft" and experimental true; a draft code is said so in the description. Nothing is marked active unless the element is reviewed or published.
// Canonical ids use urn:vibe-rounds:... (no web domain is claimed).
//   node scripts/build-fhir-package.js [--check]
const fs = require('fs');
const path = require('path');
const { buildNativePackage } = require('./build-native-package');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'encyclopedia', 'projections', 'fhir', 'package.json');
const FORMAT = 'vibe-fhir-package/1';
const URN = 'urn:vibe-rounds:encyclopedia';
const DATA_TYPE = { quantity: 'Quantity', coded: 'CodeableConcept', boolean: 'boolean', text: 'string', 'date-time': 'dateTime' };
const STATUS = { draft: 'draft', reviewed: 'active', published: 'active', deprecated: 'retired' };
const UCUM = 'http://unitsofmeasure.org';
const idOf = id => id.replace(/\./g, '-');
const pascal = id => id.split(/[^A-Za-z0-9]+/).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('');

// An element an artifact needs: a DataRequirement bound to the element's ValueSet, or (no anchor code) a plain reference. Never an invented value set.
function binder(artifacts) {
  const elements = new Map(artifacts.filter(a => a.type === 'encyclopedia-element').map(a => [a.id, a.content]));
  const bound = id => { const e = elements.get(id); return !!(e && e.anchor && Array.isArray(e.anchor.codes) && e.anchor.codes.length); };
  return id => {
    const e = elements.get(id);
    if (bound(id)) return { kind: 'input', value: { type: e.anchor.fhirResource || 'Observation', codeFilter: [{ path: 'code', valueSet: `${URN}:valueset:${id}` }] } };
    return { kind: 'ref', value: { type: 'depends-on', display: `Element ${id} (no anchor code, so no value set)`, resource: `${URN}:element:${id}|${e ? e.version : ''}` } };
  };
}

function projectTrajectories(artifacts) {
  const need = binder(artifacts);
  const out = [];
  for (const a of artifacts.filter(x => x.type === 'trajectory-definition')) {
    const t = a.content, draft = t.status === 'draft';
    const place = (action, ids) => { for (const id of ids || []) { const n = need(id); (n.kind === 'input' ? (action.input = action.input || []) : (action.documentation = action.documentation || [])).push(n.value); } };
    const entry = { id: 'entry', title: `Entry (${t.entry.label})`, description: `Label: ${t.entry.label}. This may bring a person to the pathway; it never confirms anything.` };
    place(entry, t.entry.elements);
    const actions = [entry];
    let prev = 'entry';
    for (const st of t.steps || []) {
      const act = { id: st.id, title: st.label };
      place(act, st.elements);
      for (const f of st.forms || []) { const d = (t.dependencies || []).find(x => x.kind === 'form' && x.id === f); (act.documentation = act.documentation || []).push({ type: 'depends-on', display: `Form ${f}`, resource: `${URN}:form:${f}|${d ? d.version : ''}` }); }
      if (st.dueWithinHours !== undefined) act.relatedAction = [{ actionId: prev, relationship: 'after-end', offsetRange: { high: { value: st.dueWithinHours, unit: 'h', system: UCUM, code: 'h' } } }];
      actions.push(act); prev = st.id;
    }
    out.push({
      resourceType: 'PlanDefinition', id: idOf(t.id), url: `${URN}:plandefinition:${t.id}`, version: t.version, name: pascal(t.id), title: t.name,
      status: STATUS[t.status] || 'draft', experimental: draft, description: `${t.description || t.name}${draft ? ' Status: draft.' : ''}`, action: actions,
    });
  }
  return out;
}

function projectElements(artifacts) {
  const out = { observationDefinitions: [], valueSets: [], codeSystemReferences: [], skipped: [] };
  const systems = new Map();
  const elements = artifacts.filter(a => a.type === 'encyclopedia-element').map(a => a.content);
  for (const el of elements) {
    const draft = el.status === 'draft';
    const codes = (el.anchor && Array.isArray(el.anchor.codes)) ? el.anchor.codes : [];
    if (!codes.length) { out.skipped.push({ id: el.id, version: el.version, reason: el.kind === 'composite' ? 'composite: no anchor code, so no FHIR definition' : 'no anchor code' }); continue; }
    for (const c of codes) if (!systems.has(c.system)) systems.set(c.system, []);
    for (const c of codes) systems.get(c.system).push(el.id);
    const status = STATUS[el.status] || 'draft';
    const identifier = { system: `${URN}:element`, value: `${el.id}|${el.version}` };
    const note = draft ? ' Draft: the codes are unverified placeholders.' : '';
    out.valueSets.push({
      resourceType: 'ValueSet', id: el.id.replace(/\./g, '-'), url: `${URN}:valueset:${el.id}`, version: el.version,
      name: el.id.split(/[^A-Za-z0-9]+/).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(''), title: el.name, status, experimental: draft,
      description: `Anchor codes of the element ${el.id}.${note}`,
      compose: { include: [...new Set(codes.map(c => c.system))].map(system => ({ system, concept: codes.filter(c => c.system === system).map(c => ({ code: c.code })) })) },
    });
    if (el.kind === 'observation' && el.anchor.fhirResource === 'Observation') {
      const od = {
        resourceType: 'ObservationDefinition', id: el.id.replace(/\./g, '-'), meta: { tag: [{ system: `${URN}:status`, code: el.status }] }, identifier: [identifier],
        code: { coding: codes.map(c => ({ system: c.system, code: c.code })), text: el.name },
      };
      const v = el.value;
      if (v && DATA_TYPE[v.valueType]) od.permittedDataType = [DATA_TYPE[v.valueType]];
      if (v && v.valueType === 'quantity' && v.unit) od.quantitativeDetails = { unit: { coding: [{ system: UCUM, code: v.unit }] } };
      out.observationDefinitions.push(od);
    }
  }
  const refs = artifacts.filter(a => a.type === 'terminology-reference').map(a => a.content);
  for (const [system, ids] of [...systems].sort((a, b) => a[0].localeCompare(b[0]))) {
    const r = refs.find(t => t.system === system);
    out.codeSystemReferences.push({ url: system, name: r ? r.name : null, role: r ? r.role : null, release: r ? r.release : null, usedBy: [...new Set(ids)].sort(), ...(r ? {} : { note: 'no terminology reference record for this system' }) });
  }
  return out;
}


// Part 3 (S7.06d): CQL libraries to Library, analytics specs to Measure. The CQL text is carried as it is (base64) and is NOT compiled or checked here.
// A Measure gets no population criteria: the spec holds no formulas and no CQL is written for it (nothing is invented).
function projectLibrariesAndMeasures(artifacts) {
  const need = binder(artifacts);
  const split = (deps) => { const input = [], refs = []; for (const d of deps) { const n = need(d.id); (n.kind === 'input' ? input : refs).push(n.value); } return { input, refs }; };
  const libraries = [], measures = [];
  for (const a of artifacts.filter(x => x.type === 'cql-library')) {
    const l = a.content, draft = l.status === 'draft';
    const { input, refs } = split((l.dependencies || []).filter(d => d.kind === 'element'));
    libraries.push({
      resourceType: 'Library', id: idOf(l.id), url: `${URN}:library:${l.id}`, version: l.version, name: l.libraryName || pascal(l.id), title: l.name,
      status: STATUS[l.status] || 'draft', experimental: draft,
      type: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/library-type', code: 'logic-library' }] },
      description: `${l.description || l.name}${' Optional export: no app here runs this CQL.'}${l.compiled === 'not-checked' ? ' It has not been compiled or run.' : ''}${draft ? ' Status: draft.' : ''}`,
      ...(refs.length ? { relatedArtifact: refs } : {}),
      ...(input.length ? { dataRequirement: input } : {}),
      content: [{ contentType: 'text/cql', data: Buffer.from(l.source, 'utf8').toString('base64') }],
    });
  }
  for (const a of artifacts.filter(x => x.type === 'analytics-spec')) {
    const sp = a.content, draft = sp.status === 'draft', m = sp.measure || {};
    const input = (sp.inputs || []).find(i => i.id === m.input);
    const range = m.kind === 'proportion-in-range' && m.range ? ` Range ${m.range.low} to ${m.range.high}.` : '';
    const rel = [];
    for (const i of sp.inputs || []) { const n = need(i.elementId); rel.push(n.kind === 'input' ? { type: 'depends-on', display: `Input ${i.id} (${i.role}): element ${i.elementId}`, resource: n.value.codeFilter[0].valueSet } : { ...n.value, display: `Input ${i.id} (${i.role}): ${n.value.display}` }); }
    measures.push({
      resourceType: 'Measure', id: idOf(sp.id), url: `${URN}:measure:${sp.id}`, version: sp.version, name: pascal(sp.id), title: m.label || sp.name,
      status: STATUS[sp.status] || 'draft', experimental: draft,
      identifier: [{ system: `${URN}:measure-kind`, value: m.kind }],
      description: `${sp.description || sp.name} Kind: ${m.kind}${input ? ` on ${input.elementId}` : ''}.${range} Apps: ${(sp.apps || []).join(', ')}. No population criteria: the apps do not read specs yet and no CQL was written for it.${draft ? ' Status: draft.' : ''}`,
      ...(m.kind === 'proportion-in-range' ? { scoring: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/measure-scoring', code: 'proportion' }] } } : {}),
      relatedArtifact: rel,
    });
  }
  return { libraries, measures };
}

function buildFhirPackage(entries, readFile) {
  const native = buildNativePackage(entries, readFile);
  if (native.problems.length) return { text: '', problems: native.problems };
  const artifacts = JSON.parse(native.text).artifacts;
  const pkg = { format: FORMAT, source: 'encyclopedia/index.json', note: 'Definitions and bindings only. No patient resources, no Questionnaire. Draft stays draft.', ...projectElements(artifacts), planDefinitions: projectTrajectories(artifacts), ...(({ libraries, measures }) => ({ libraries, measures }))(projectLibrariesAndMeasures(artifacts)) };
  return { text: JSON.stringify(pkg, null, 2) + '\n', problems: [] };
}

module.exports = { buildFhirPackage, projectElements, projectTrajectories, projectLibrariesAndMeasures, OUT };

if (require.main === module) {
  const idx = JSON.parse(fs.readFileSync(path.join(ROOT, 'encyclopedia', 'index.json'), 'utf8'));
  const { text, problems } = buildFhirPackage(idx.entries, p => fs.readFileSync(path.join(ROOT, p)));
  if (problems.length) { for (const p of problems) console.error(`FHIR-INVALID ${p}`); process.exit(1); }
  if (process.argv.includes('--check')) {
    const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (now !== text) { console.error('FHIR-STALE encyclopedia/projections/fhir/package.json does not match the index.\nin plain words: run: node scripts/build-fhir-package.js'); process.exit(1); }
    console.log('fhir package is current');
  } else { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, text); const p = JSON.parse(text); console.log(`wrote fhir package (${p.observationDefinitions.length} ObservationDefinition, ${p.valueSets.length} ValueSet, ${p.codeSystemReferences.length} code systems, ${p.skipped.length} skipped, ${p.planDefinitions.length} PlanDefinition, ${p.libraries.length} Library, ${p.measures.length} Measure)`); }
}
