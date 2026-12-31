// Checks every care pathway (role care-pathway, fhir/pathways/<id>.json). Case "pathways" under fhir/case/ are
// analytics step lists and are not checked here.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validatePathway } from './pathway/validate.mjs';

const schema = JSON.parse(fs.readFileSync(new URL('./pathway/vie-pathway-1.json', import.meta.url)));

// A combined pathway keeps every element of its members exactly once and says which ones they share.
function checkCombined(p, files, read) {
  const errors = [], from = new Map(), originals = [];
  if (new Set(p.members.map(m => m.id)).size !== p.members.length) errors.push('a member is listed twice');
  for (const m of p.members) {
    const path = `fhir/pathways/${m.id}.json`;
    let member;
    try { if (files.some(f => f.path === path)) member = JSON.parse(read(path)); } catch { /* reported for the member itself */ }
    if (member?.version !== m.version || !Array.isArray(member.elements)) { errors.push(`member ${m.id} ${m.version} is not in the manifest`); continue; }
    for (const e of member.elements) { from.set(e.id, [...(from.get(e.id) ?? []), m.id]); originals.push(e); }
  }
  const kept = new Map(p.elements.map(e => [e.id, e]));
  for (const id of kept.keys()) if (!from.has(id)) errors.push(`element "${id}" belongs to no member`);
  for (const [id, members] of from) if (!kept.has(id)) errors.push(`element "${id}" of ${members.join(', ')} was dropped`);
  // nothing a member says may get lost in the merge
  const items = e => [...(e.evidence ?? []).map(x => `evidence ${x.url} ${x.appliesTo}`), ...(e.capture ?? []).map(x => `capture ${x.label}`),
    ...(e.measures ?? []).map(x => `measure ${x.id}`), ...Object.entries(e.needs ?? {}).flatMap(([k, v]) => Array.isArray(v) ? v.map(x => `${k} ${x}`) : [])];
  for (const e of originals) {
    const into = kept.get(e.id);
    if (!into) continue;
    const have = new Set(items(into));
    for (const x of items(e)) if (!have.has(x)) errors.push(`element "${e.id}" lost ${x}`);
    if (e.essential && !into.essential) errors.push(`element "${e.id}" is no longer essential`);
  }
  const shared = new Map((p.shared ?? []).map(s => [s.element, [...s.from].sort().join()]));
  for (const [id, members] of from) if (members.length > 1 && !shared.has(id)) errors.push(`element "${id}" is shared but not listed as shared`);
  for (const [id, listed] of shared) if (listed !== [...(from.get(id) ?? [])].sort().join()) errors.push(`shared element "${id}" lists the wrong members`);
  for (const c of p.conflicts ?? []) for (const ref of c.between) {
    const [member, id] = ref.split(':');
    if (!from.get(id)?.includes(member)) errors.push(`conflict refers to unknown element "${ref}"`);
  }
  return errors;
}

export function checkPathways(files, read) {
  const problems = [];
  for (const f of files) {
    const match = /^fhir\/pathways\/([a-z0-9][a-z0-9.-]*)\.json$/.exec(f.path);
    if (f.role !== 'care-pathway') {
      if (f.path.startsWith('fhir/pathways/')) problems.push(`${f.path}: must have the role care-pathway`);
      continue;
    }
    if (!match) { problems.push(`${f.path}: a care pathway belongs at fhir/pathways/<id>.json`); continue; }
    let p;
    try { p = JSON.parse(read(f.path)); } catch { problems.push(`${f.path}: is not readable JSON`); continue; }
    const errors = validatePathway(schema, p);
    if (!errors.length) {
      if (p.id !== match[1]) errors.push('id differs from the file name');
      if (p.origin === 'ai-draft' && !p.reviews?.length && p.publication !== 'draft') errors.push('an unreviewed AI draft must stay draft');
    }
    if (!errors.length && p.kind === 'combined') errors.push(...checkCombined(p, files, read));
    problems.push(...errors.map(e => `${f.path}: ${e}`));
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL('../', import.meta.url);
  const { files } = JSON.parse(fs.readFileSync(new URL('fhir/manifest.json', root)));
  const problems = checkPathways(files, p => fs.readFileSync(new URL(p, root), 'utf8'));
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log(`${files.filter(f => f.role === 'care-pathway').length} care pathways OK`);
}
