import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDesigns } from './check-designs.mjs';

const sha = 'a'.repeat(64);
const pathway = { version: '1.0.0', elements: [{ id: 'e1' }] };
const good = () => ({ format: 'vie-design/1', id: 'd1', title: 'D', pathway: { id: 'p', version: '1.0.0', sha256: sha }, setup: {}, mode: 'reference',
  publication: 'draft', reviews: { clinical: [], evidence: [], local: [] }, decisions: [{ element: 'e1', action: 'adopt' }], measures: [], channels: ['emr'], escalations: [], history: [] });
const run = (d, role = 'reference-design') => checkDesigns(
  [{ path: 'fhir/pathways/p.json', role: 'care-pathway', sha256: sha }, { path: 'fhir/designs/d1.json', role }],
  p => JSON.stringify(p.includes('pathways') ? pathway : d));

test('a sound design passes', () => assert.deepEqual(run(good()), []));

test('each broken rule is reported', () => {
  const cases = [
    [d => { d.publication = 'published'; }, /stay draft/],
    [d => { d.decisions[0].action = 'exclude'; d.mode = 'adapted'; }, /reason/],
    [d => { d.pathway.sha256 = 'b'.repeat(64); }, /sha256/],
    [d => { d.decisions[0].element = 'e9'; }, /elements/],
    [d => { d.id = 'other'; }, /file name/],
    [d => { d.patients = []; }, /not part/],
  ];
  for (const [change, message] of cases) { const d = good(); change(d); assert.match(run(d).join(), message); }
  assert.match(run(good(), 'form').join(), /role reference-design/);
});
