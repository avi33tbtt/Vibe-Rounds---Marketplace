// Checks every published reference design (role reference-design, fhir/designs/<id>.json, format vie-design/1).
// It checks the shape and the honesty rules, not whether the care in it is right.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const text = v => typeof v === 'string' && v.trim() !== '';
const list = v => Array.isArray(v) && v.every(x => x !== null && typeof x === 'object');
const KEYS = ['format', 'id', 'title', 'pathway', 'setup', 'mode', 'publication', 'reviews', 'decisions', 'measures', 'channels', 'escalations', 'history'];

export function checkDesign(d, files, read) {
  if (d?.format !== 'vie-design/1') return ['is not a vie-design/1 file'];
  const errors = Object.keys(d).filter(k => !KEYS.includes(k)).map(k => `${k} is not part of the format`);
  if (!text(d.title)) errors.push('needs a title');
  if (!['decisions', 'measures', 'escalations', 'history'].every(k => list(d[k])) || !Array.isArray(d.channels)) return [...errors, 'a list is missing'];
  if (!['clinical', 'evidence', 'local'].every(k => list(d.reviews?.[k]) && d.reviews[k].every(r => text(r.by) && text(r.date)))) return [...errors, 'reviews need clinical, evidence and local lists, each entry with by and date'];
  if (!['draft', 'under-review', 'published', 'deprecated'].includes(d.publication)) errors.push('publication is not known');
  if (!d.reviews.clinical.length && d.publication !== 'draft') errors.push('a design without clinical review must stay draft');
  if (d.channels.some(c => !['emr', 'phr', 'cip'].includes(c))) errors.push('channels may only be emr, phr or cip');
  for (const x of d.decisions) {
    if (!['adopt', 'adapt', 'exclude', 'add'].includes(x.action)) errors.push(`${x.element}: the action is not known`);
    else if (x.action !== 'adopt' && !text(x.reason)) errors.push(`${x.element}: needs a reason`);
  }
  const mode = d.decisions.some(x => x.action === 'add') ? 'custom' : d.decisions.some(x => x.action !== 'adopt') ? 'adapted' : 'reference';
  if (d.mode !== mode) errors.push('mode does not match the decisions');

  const path = `fhir/pathways/${d.pathway?.id}.json`, listed = files.find(f => f.path === path && f.role === 'care-pathway');
  if (!listed || !text(d.pathway.version) || !/^[0-9a-f]{64}$/.test(d.pathway.sha256 ?? '')) return [...errors, 'pathway needs a listed care pathway id, its version and sha256'];
  // A design of an older copy stays valid; only the current copy can be compared element by element.
  const current = JSON.parse(read(path));
  if (current.version === d.pathway.version) {
    if (listed.sha256 !== d.pathway.sha256) errors.push('pathway sha256 differs from the pathway of this version');
    const ids = new Set(current.elements.map(e => e.id));
    for (const x of d.decisions) if ((x.action === 'add') === ids.has(x.element)) errors.push(`${x.element}: does not fit the pathway's elements`);
  }
  return errors;
}

export function checkDesigns(files, read) {
  const problems = [];
  for (const f of files) {
    if (f.role !== 'reference-design') {
      if (f.path.startsWith('fhir/designs/')) problems.push(`${f.path}: must have the role reference-design`);
      continue;
    }
    const match = /^fhir\/designs\/([a-z0-9][a-z0-9.-]*)\.json$/.exec(f.path);
    if (!match) { problems.push(`${f.path}: a reference design belongs at fhir/designs/<id>.json`); continue; }
    let d, errors;
    try { d = JSON.parse(read(f.path)); errors = checkDesign(d, files, read); } catch { errors = ['is not readable JSON']; }
    if (d && d.id !== match[1]) errors.push('id differs from the file name');
    problems.push(...errors.map(e => `${f.path}: ${e}`));
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL('../', import.meta.url);
  const { files } = JSON.parse(fs.readFileSync(new URL('fhir/manifest.json', root)));
  const problems = checkDesigns(files, p => fs.readFileSync(new URL(p, root), 'utf8'));
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log(`${files.filter(f => f.role === 'reference-design').length} reference designs OK`);
}
