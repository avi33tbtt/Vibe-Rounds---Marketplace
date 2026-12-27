import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPathways } from './check-pathways.mjs';

// invented example, not clinical content
const good = { format: 'vie-pathway/1', id: 'demo', version: '0.1.0', title: 'Demo', kind: 'single', publication: 'draft', origin: 'ai-draft',
  elements: [{ id: 'check-a', title: 'Check A', stage: 'monitor', essential: false }] };
const run = (p, path = 'fhir/pathways/demo.json', role = 'care-pathway') => checkPathways([{ path, role }], () => JSON.stringify(p)).join(' ');

test('a valid draft passes; other roles are left alone', () => {
  assert.equal(run(good), '');
  assert.equal(run({}, 'fhir/case/pathways/x.json', 'template'), '');
});

test('bad pathways say why', () => {
  assert.match(run({ ...good, version: '1' }), /version/);
  assert.match(run({ ...good, id: 'other' }), /file name/);
  assert.match(run({ ...good, publication: 'under-review' }), /must stay draft/);
  assert.match(run(good, 'fhir/demo.json'), /belongs at/);
  assert.match(run(good, 'fhir/pathways/demo.json', 'template'), /role care-pathway/);
});
