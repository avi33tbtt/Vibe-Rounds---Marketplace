// Row G0b: the Marketplace refresh. Synthetic data only. Not for clinical use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { planRefresh } from '../scripts/refresh-market.js';
import { checkImmutable, checkMarket, readFiles } from '../scripts/check-market.js';

const ROOT = new URL('../', import.meta.url).pathname;
const CCIS = process.env.CCIS_DIR ? resolve(process.env.CCIS_DIR) : null;
const skip = CCIS ? false : 'set CCIS_DIR to a CCIS checkout to run this case';
const lib = CCIS ? await import(pathToFileURL(join(CCIS, 'ccis-market.js')).href) : {};
const folder = (root) => ({ indexText: readFileSync(join(root, 'index.json'), 'utf8'), files: readFiles(root) });
const sha = (t) => createHash('sha256').update(t).digest('hex');
const sha256 = (t) => `sha256:${sha(t)}`;

// Tiny in-memory markets built with the CCIS publish code would need fixtures; instead a stub loader keeps these cases pure.
const ent = (id, text, status = 'draft') => ({ id, version: '0.1.0', type: 'pathway', path: `artefacts/${id}/0.1.0.json`, status, checksum: sha256(text) });
const mk = (items) => ({ indexText: JSON.stringify({ entries: items.map(([i, t, s]) => ent(i, t, s)) }), files: Object.fromEntries(items.map(([i, t]) => [`artefacts/${i}/0.1.0.json`, t])) });
const stub = {
  loadMarket: ({ indexText, files }) => ({ ok: true, market: { index: { format: 'ccis-market/1', entries: JSON.parse(indexText).entries }, files } }),
  indexText: (m) => JSON.stringify({ entries: [...m.index.entries].sort((x, y) => (x.id < y.id ? -1 : 1)) }),
};

test('1 a held draft file with different text is replaced and the list has the exact checksums', () => {
  const r = planRefresh(mk([['a', 'old']]), mk([['a', 'new']]), stub);
  assert.equal(r.ok, true);
  assert.deepEqual(r.replaced, { 'artefacts/a/0.1.0.json': 'new' });
  assert.deepEqual(r.refresh.map((x) => [x.from, x.to]), [[sha('old'), sha('new')]]);
});

test('2 a non-draft held entry is refused', () => {
  const r = planRefresh(mk([['a', 'old', 'released']]), mk([['a', 'new']]), stub);
  assert.deepEqual(r, { ok: false, findings: [{ id: 'REFRESH-NOT-DRAFT', path: 'artefacts/a/0.1.0.json' }] });
});

test('3 a new entry is added and an identical one is untouched', () => {
  const r = planRefresh(mk([['a', 'same']]), mk([['a', 'same'], ['b', 'extra']]), stub);
  assert.deepEqual(Object.keys(r.added), ['artefacts/b/0.1.0.json']);
  assert.deepEqual(r.replaced, {});
  assert.deepEqual(r.refresh, []);
});

test('4 the new index swaps the refreshed entry and stays sorted', () => {
  const r = planRefresh(mk([['b', 'old'], ['a', 'x']]), mk([['b', 'new'], ['c', 'y']]), stub);
  const e = JSON.parse(r.indexText).entries;
  assert.deepEqual(e.map((x) => x.id), ['a', 'b', 'c']);
  assert.equal(e.find((x) => x.id === 'b').checksum, sha256('new'));
});

test('5 checkImmutable accepts the result with the returned list and refuses it with none', () => {
  const base = mk([['a', 'old']]), from = mk([['a', 'new']]);
  const r = planRefresh(base, from, stub);
  const head = { indexText: r.indexText, files: { ...base.files, ...r.replaced } };
  assert.deepEqual(checkImmutable(base, head, r.refresh), []);
  assert.ok(checkImmutable(base, head, []).length > 0);
});

test('6 the committed market is the planned refresh of the old one (refresh.json matches the files)', { skip }, () => {
  const list = JSON.parse(readFileSync(join(ROOT, 'refresh.json'), 'utf8')).refresh;
  const head = folder(ROOT);
  assert.equal(list.length, 4);
  for (const x of list) assert.equal(sha(head.files[x.path]), x.to);
  const r = planRefresh(head, folder(join(CCIS, 'market-ecosystem')), lib);
  assert.equal(r.ok, true);
  assert.deepEqual([r.replaced, r.added, r.refresh], [{}, {}, []]);
  assert.equal(r.indexText, head.indexText);
});

test('7 the committed market passes the full check and holds the six analytics packages', { skip }, async () => {
  assert.deepEqual(await checkMarket({ ccis: CCIS }), []);
  const e = JSON.parse(folder(ROOT).indexText).entries;
  assert.equal(e.filter((x) => x.type === 'analytics-package' && !x.id.startsWith('snake.')).length, 6);
});

test('8 the snake demo files equal the CCIS market byte for byte', { skip }, () => {
  const demo = folder(join(CCIS, 'market')), head = folder(ROOT);
  for (const [p, t] of Object.entries(demo.files)) assert.equal(head.files[p], t, p);
});
