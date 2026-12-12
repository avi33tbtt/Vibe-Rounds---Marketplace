// S5.17d: check-market.js refuses a bad install list. Synthetic data only. Not for clinical use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, appendFileSync, rmSync, mkdtempSync, cpSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkInstallList } from '../scripts/check-market.js';
import { plainFor } from '../scripts/plain-findings.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const copy = () => {
  const d = mkdtempSync(join(tmpdir(), 'cil-'));
  for (const p of ['fhir', 'artefacts', 'index.json', 'encyclopedia', 'slices', 'packs', 'install-list.json']) cpSync(join(ROOT, p), join(d, p), { recursive: true });
  return d;
};
const edit = (d, f, fn) => { const p = join(d, f); writeFileSync(p, fn(readFileSync(p, 'utf8'))); };

test('the real install list has no finding', () => assert.deepEqual(checkInstallList({ root: ROOT }), []));

test('a missing list is C2-LIST-MISSING', () => {
  const d = copy(); rmSync(join(d, 'install-list.json'));
  assert.deepEqual(checkInstallList({ root: d }), [{ id: 'C2-LIST-MISSING', path: 'install-list.json' }]);
});
test('a list that is not JSON or has a bad shape is C2-LIST-INVALID', () => {
  let d = copy(); writeFileSync(join(d, 'install-list.json'), '{ nope');
  assert.deepEqual(checkInstallList({ root: d }), [{ id: 'C2-LIST-INVALID', path: 'install-list.json' }]);
  d = copy(); edit(d, 'install-list.json', (t) => t.replace('"kind": "relation"', '"kind": "bogus"'));
  assert.ok(checkInstallList({ root: d }).some((f) => f.id === 'C2-LIST-INVALID'));
});
test('a stale list is C2-LIST-STALE', () => {
  const d = copy(); edit(d, 'install-list.json', (t) => t.replace('"starter"', '"draft"'));
  assert.deepEqual(checkInstallList({ root: d }).map((f) => f.id), ['C2-LIST-STALE']);
});
test('a changed listed file is a source finding and a checksum finding, naming the path only', () => {
  const d = copy(); const f = 'encyclopedia/relation-set/dm.hba1c-relations/0.1.0.json';
  appendFileSync(join(d, f), ' ');
  const r = checkInstallList({ root: d });
  assert.ok(r.some((x) => x.id === 'C2-LIST-SOURCE' && x.path === f));
  assert.ok(r.some((x) => x.id === 'C2-LIST-CHECKSUM' && x.path === f));
  assert.ok(r.every((x) => Object.keys(x).sort().join() === 'id,path'));
});
test('a missing listed file is C2-LIST-FILE-MISSING', () => {
  const d = copy(); const f = 'fhir/cohort/modules/htn.json';
  rmSync(join(d, f));
  assert.ok(checkInstallList({ root: d }).some((x) => x.id === 'C2-LIST-FILE-MISSING' && x.path === f));
});
test('a wrong checksum in the list is C2-LIST-CHECKSUM', () => {
  const d = copy(); const l = JSON.parse(readFileSync(join(d, 'install-list.json'), 'utf8'));
  l.entries[0].checksum = 'sha256:' + '0'.repeat(64);
  writeFileSync(join(d, 'install-list.json'), JSON.stringify(l, null, 2) + '\n');
  const r = checkInstallList({ root: d });
  assert.ok(r.some((x) => x.id === 'C2-LIST-CHECKSUM' && x.path === l.entries[0].path));
});
test('a slice named in the list but absent is C2-LIST-SLICE-MISSING', () => {
  const d = copy(); const l = JSON.parse(readFileSync(join(d, 'install-list.json'), 'utf8'));
  l.entries[0].slicePath = 'slices/none.json';
  writeFileSync(join(d, 'install-list.json'), JSON.stringify(l, null, 2) + '\n');
  assert.ok(checkInstallList({ root: d }).some((x) => x.id === 'C2-LIST-SLICE-MISSING' && x.path === 'slices/none.json'));
});
test('an altered slice is C2-LIST-SLICE-CHECKSUM, for both packages', () => {
  for (const id of ['core.fever-trajectory', 'core.fever-chart']) {
    const d = copy(); const f = `slices/${id}/0.1.0.json`;
    writeFileSync(join(d, f), readFileSync(join(d, f), 'utf8') + ' ');
    assert.ok(checkInstallList({ root: d }).some((x) => x.id === 'C2-LIST-SLICE-CHECKSUM' && x.path === f), id);
  }
});
test('every list finding code has plain-words text', () => {
  for (const c of ['MISSING', 'INVALID', 'STALE', 'SOURCE', 'FILE-MISSING', 'CHECKSUM', 'SLICE-MISSING', 'SLICE-CHECKSUM']) assert.ok(plainFor(`C2-LIST-${c}`), c);
});
test('VCF can list from the list alone: its entries are relations, each with an existing file and the recorded checksum', () => {
  const l = JSON.parse(readFileSync(join(ROOT, 'install-list.json'), 'utf8'));
  const vcf = l.entries.filter((e) => e.fits.includes('vcf'));
  assert.ok(vcf.length >= 3);
  for (const e of vcf) { assert.ok(existsSync(join(ROOT, e.path))); assert.match(e.checksum, /^sha256:[0-9a-f]{64}$/); }
});
