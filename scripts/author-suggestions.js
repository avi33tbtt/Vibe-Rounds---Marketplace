#!/usr/bin/env node
'use strict';
// Encyclopedia chunk 6.1: suggestions to authors (Channel A). Rules over the authored files only: no LLM, no network,
// no patient data, nothing is changed and no code is proposed. PROTOTYPE. Synthetic data only. Not for clinical use.
//   authorSuggestions({ elements, others }) -> [{ rule, id, text }]
// Rules: unused (no other artifact names the element), thin-pathway (fewer than 2 steps), shared-code and same-name
// (possible reuse), mapping (from mapping-coverage), old-dependency (names an older element version than the newest).
// Not covered: related knowledge and usage feedback (no usage log exists).
//   node scripts/author-suggestions.js [--json]
const fs = require('fs');
const path = require('path');
const { mappingCoverage } = require('./mapping-coverage');

const newer = (a, b) => a.localeCompare(b, 'en', { numeric: true }) > 0;
const strings = (v, out) => {
  if (typeof v === 'string') out.add(v);
  else if (v && typeof v === 'object') Object.values(v).forEach(x => strings(x, out));
  return out;
};
const latest = list => [...list.reduce((m, a) => (!m.has(a.id) || newer(a.version, m.get(a.id).version) ? m.set(a.id, a) : m), new Map()).values()];

function authorSuggestions({ elements = [], others = [] }) {
  const els = latest(elements);
  const arts = latest(others);
  const out = [];
  const add = (rule, id, text) => out.push({ rule, id, text });

  const named = strings(arts, new Set());
  for (const e of els) if (!named.has(e.id) && !named.has(`element:${e.id}`)) add('unused', e.id, 'No relation, form, pathway or spec uses this element.');

  for (const a of arts) {
    if (a.type === 'trajectory-definition' && (a.steps || []).length < 2) add('thin-pathway', a.id, 'The pathway has fewer than 2 steps.');
    for (const d of a.dependencies || []) {
      const e = d.kind === 'element' && els.find(x => x.id === d.id);
      if (e && newer(e.version, d.version)) add('old-dependency', a.id, `Uses ${d.id} ${d.version}; ${e.version} exists.`);
    }
  }

  const groups = new Map();
  const put = (rule, key, id) => {
    const k = `${rule}\n${key}`;
    if (!groups.has(k)) groups.set(k, new Set());
    groups.get(k).add(id);
  };
  for (const e of els) {
    for (const c of (e.anchor && e.anchor.codes) || []) put('shared-code', `${c.system}|${c.code}`, e.id);
    if (e.name) put('same-name', e.name.trim().toLowerCase(), e.id);
  }
  for (const [k, ids] of groups) if (ids.size > 1) {
    const [rule, key] = k.split('\n');
    add(rule, [...ids].sort().join(', '), `Both use "${key}": check whether one can be reused.`);
  }

  for (const r of mappingCoverage(els).elements) {
    if (r.state === 'unmapped' || r.state === 'wrong-system') add('mapping', r.id, `Mapping is ${r.state}.`);
    for (const g of r.gaps || []) if (g === 'no-icd-crosswalk') add('mapping', r.id, 'Condition has no ICD-10 crosswalk.');
  }
  return out.sort((a, b) => a.rule.localeCompare(b.rule) || a.id.localeCompare(b.id));
}

function load(root = path.join(__dirname, '..', 'encyclopedia')) {
  const elements = [];
  const others = [];
  for (const type of fs.readdirSync(root)) {
    if (['projections', 'terminology-reference', 'index.json'].includes(type)) continue;
    for (const id of fs.readdirSync(path.join(root, type))) {
      for (const f of fs.readdirSync(path.join(root, type, id)).filter(n => n.endsWith('.json'))) {
        (type === 'encyclopedia-element' ? elements : others).push(JSON.parse(fs.readFileSync(path.join(root, type, id, f), 'utf8')));
      }
    }
  }
  return { elements, others };
}

module.exports = { authorSuggestions, load };

if (require.main === module) {
  const list = authorSuggestions(load());
  if (process.argv.includes('--json')) console.log(JSON.stringify(list, null, 2));
  else {
    for (const s of list) console.log(`${s.rule}\t${s.id}\t${s.text}`);
    console.log(`${list.length} suggestion(s). Suggestions only; nothing was changed.`);
  }
}
