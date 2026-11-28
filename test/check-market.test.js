// Row C2: the Marketplace check. Synthetic data only. Not for clinical use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkImmutable, checkMarket, readFiles } from '../scripts/check-market.js';

const ROOT = new URL('../', import.meta.url).pathname;
const CCIS = process.env.CCIS_DIR ? resolve(process.env.CCIS_DIR) : null;
const skip = CCIS ? false : 'set CCIS_DIR to a CCIS checkout to run this case';
const indexText = readFileSync(new URL('../index.json', import.meta.url), 'utf8');
const files = () => readFiles(ROOT);
const some = () => Object.keys(files())[0];
const ids = (f) => f.map((x) => x.id);

test('1 only additions pass the immutability check', () => {
  const base = { indexText, files: files() };
  const head = { indexText, files: { ...files(), 'artefacts/new.thing/0.1.0.json': '{}' } };
  assert.deepEqual(checkImmutable(base, head), []);
});

test('2 a changed released file is refused and names its path', () => {
  const p = some();
  const r = checkImmutable({ indexText, files: files() }, { indexText, files: { ...files(), [p]: files()[p] + ' ' } });
  assert.deepEqual(r, [{ id: 'C2-IMM-CHANGED', path: p }]);
});

test('3 a deleted released file is refused', () => {
  const p = some();
  const head = files(); delete head[p];
  assert.deepEqual(ids(checkImmutable({ indexText, files: files() }, { indexText, files: head })), ['C2-IMM-DELETED']);
});

test('4 a changed index entry for a released artefact is refused', () => {
  const idx = JSON.parse(indexText);
  idx.entries[0].status = 'withdrawn';
  const r = checkImmutable({ indexText, files: files() }, { indexText: JSON.stringify(idx), files: files() });
  assert.deepEqual(r, [{ id: 'C2-IMM-ENTRY', path: idx.entries[0].path }]);
});

test('5 the repo market passes the full check', { skip }, async () => {
  assert.deepEqual(await checkMarket({ ccis: CCIS }), []);
});

test('6 one changed byte is refused (M-010)', { skip }, async () => {
  const f = files(); const p = some();
  f[p] = f[p].replace('"', '"​');
  const r = await checkMarket({ ccis: CCIS, files: f, indexText });
  assert.ok(ids(r).includes('C2-M-010'));
});

test('7 a stray file under artefacts is refused (M-011) and a non-JSON file is named', { skip }, async () => {
  const f = { ...files(), 'artefacts/stray.txt': 'x' };
  const r = await checkMarket({ ccis: CCIS, files: f, indexText });
  assert.deepEqual(ids(r).sort(), ['C2-M-011', 'C2-NOT-JSON']);
});

test('8 an index entry whose validation outcome is not passed is refused', { skip }, async () => {
  const idx = JSON.parse(indexText);
  idx.entries[0].validation.outcome = 'failed';
  const r = await checkMarket({ ccis: CCIS, files: files(), indexText: JSON.stringify(idx) });
  assert.deepEqual(ids(r), ['C2-ENTRY-NOT-PASSED']);
});
