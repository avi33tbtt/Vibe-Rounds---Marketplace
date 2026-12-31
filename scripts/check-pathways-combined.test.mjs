import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkPathways } from './check-pathways.mjs';

const root = new URL('../', import.meta.url);
const { files } = JSON.parse(fs.readFileSync(new URL('fhir/manifest.json', root)));
const read = p => fs.readFileSync(new URL(p, root), 'utf8');
const combined = 'fhir/pathways/dm2-htn.json';
const changed = change => checkPathways(files, p => {
  if (p !== combined) return read(p);
  const json = JSON.parse(read(p)); change(json); return JSON.stringify(json);
}).join(' ');

test('the published pathways pass; shared elements appear once', () => {
  assert.deepEqual(checkPathways(files, read), []);
  const p = JSON.parse(read(combined)), ids = p.elements.map(e => e.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(p.shared.length && p.conflicts.length);
});

test('a dropped element, unlisted sharing or a bad conflict reference is refused', () => {
  assert.match(changed(p => { p.elements = p.elements.filter(e => e.id !== 'eye-check'); }), /was dropped/);
  assert.match(changed(p => { p.shared = []; }), /not listed as shared/);
  assert.match(changed(p => { p.elements.find(e => e.id === 'bp-measurement').evidence.pop(); }), /lost evidence/);
  assert.match(changed(p => { p.shared.push({ element: 'eye-check', from: ['dm2', 'htn'] }); }), /wrong members/);
  assert.match(changed(p => { p.conflicts[0].between[0] = 'dm2:nothing'; }), /unknown element/);
});
