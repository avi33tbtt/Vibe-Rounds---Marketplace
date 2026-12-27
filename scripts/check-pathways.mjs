// Checks every care pathway (role care-pathway, fhir/pathways/<id>.json). Case "pathways" under fhir/case/ are
// analytics step lists and are not checked here.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validatePathway } from './pathway/validate.mjs';

const schema = JSON.parse(fs.readFileSync(new URL('./pathway/vie-pathway-1.json', import.meta.url)));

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
