// Row C16: the Marketplace merge. Synthetic data only. Not for clinical use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mergeMarkets, parseShare } from '../scripts/merge-market.js';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';
import { checkImmutable, readFiles } from '../scripts/check-market.js';

const ROOT = new URL('../', import.meta.url).pathname;
const CCIS = process.env.CCIS_DIR ? resolve(process.env.CCIS_DIR) : null;
const skip = CCIS ? false : 'set CCIS_DIR to a CCIS checkout to run this case';
const lib = CCIS ? await import(pathToFileURL(join(CCIS, 'ccis-market.js')).href) : {};
const folder = (root) => ({ indexText: readFileSync(join(root, 'index.json'), 'utf8'), files: readFiles(root) });
const head = () => folder(ROOT);
const add = () => folder(join(CCIS, 'market-ecosystem'));
// The market as it was before the import: the committed one without the ecosystem entries and files.
const base = () => {
  const h = head(), paths = new Set(JSON.parse(add().indexText).entries.map((e) => e.path));
  const files = Object.fromEntries(Object.entries(h.files).filter(([p]) => !paths.has(p)));
  const idx = JSON.parse(h.indexText);
  return { indexText: lib.indexText({ index: { format: idx.format, entries: idx.entries.filter((e) => !paths.has(e.path)) }, files }), files };
};
const run = (b = base(), a = add()) => mergeMarkets(b, a, lib);

test('1 the market before the import and the ecosystem folder merge into 28 sorted entries', { skip }, () => {
  const r = run();
  assert.equal(r.ok, true);
  const e = JSON.parse(r.indexText).entries;
  assert.equal(e.length, 28);
  const key = (x) => `${x.id}\u0000${x.version}`;
  assert.deepEqual(e.map(key), e.map(key).sort());
});

test('2 the committed index.json equals the merged index byte for byte', { skip }, () => {
  assert.equal(head().indexText, run().indexText);
});

test('3 every imported artefact equals its source file byte for byte, and only .json, LF-only files were added', { skip }, () => {
  const a = add(), h = head();
  assert.equal(Object.keys(a.files).length, 22);
  for (const [p, t] of Object.entries(a.files)) { assert.equal(h.files[p], t, p); assert.ok(p.endsWith('.json') && !t.includes('\r'), p); }
});

test('4 merging a folder that is already merged is refused, not repeated', { skip }, () => {
  const r = mergeMarkets(head(), add(), lib);
  assert.equal(r.ok, false);
  assert.ok(r.findings.length === 22 && r.findings.every((f) => f.id === 'MERGE-DUP'));
  assert.equal('added' in r, false);
});

test('5 one changed byte in the folder to add is refused and nothing is returned to write', { skip }, () => {
  const a = add(), p = Object.keys(a.files)[0];
  a.files[p] = a.files[p].replace('"', '"\u200b');
  const r = run(base(), a);
  assert.deepEqual(r.findings.map((f) => f.id), ['MERGE-LOAD-ADD']);
  assert.equal('added' in r, false);
});

test('6 a folder that does not load is refused, and so is a base that does not load', { skip }, () => {
  assert.deepEqual(run(base(), { indexText: 'not json', files: {} }).findings.map((f) => f.id), ['MERGE-LOAD-ADD']);
  assert.deepEqual(run({ indexText: 'not json', files: {} }, add()).findings.map((f) => f.id), ['MERGE-LOAD-BASE']);
});

test('7 the import changed no released file or entry (immutability check against the pre-import market)', { skip }, () => {
  assert.deepEqual(checkImmutable(base(), head()), []);
});

test('8 the merge is deterministic and does not change its inputs', { skip }, () => {
  const b = base(), a = add(), bs = JSON.stringify(b), as = JSON.stringify(a);
  assert.equal(run(b, a).indexText, run(b, a).indexText);
  assert.equal(JSON.stringify(b), bs);
  assert.equal(JSON.stringify(a), as);
});

// ---- U1.2: the Studio one-file download (studio-market-files/1) ----
const shareText = (folder) => `${JSON.stringify({ format: 'studio-market-files/1', files: { 'index.json': folder.indexText, ...folder.files } }, null, 2)}\n`;

test('9 parseShare turns the one file into a market folder, and refuses bad files by rule id only', () => {
  const ok = parseShare(shareText({ indexText: '{}', files: { 'artefacts/a.b/0.1.0.json': 'x' } }));
  assert.deepEqual([ok.ok, ok.folder.indexText, Object.keys(ok.folder.files)], [true, '{}', ['artefacts/a.b/0.1.0.json']]);
  const f = (files, format = 'studio-market-files/1') => parseShare(JSON.stringify({ format, files })).id;
  assert.equal(parseShare('{nope').id, 'SHARE-JSON');
  assert.equal(f({}, 'other'), 'SHARE-FORMAT');
  assert.equal(parseShare(JSON.stringify({ format: 'studio-market-files/1' })).id, 'SHARE-FILES');
  assert.equal(f({ 'artefacts/a/1.0.0.json': 'x' }), 'SHARE-NO-INDEX');
  for (const bad of ['../x.json', '/abs.json', 'artefacts/a/../b/1.0.0.json', 'artefacts\\a\\1.0.0.json', 'other.json']) assert.equal(f({ 'index.json': '{}', [bad]: 'x' }), 'SHARE-PATH', bad);
  assert.equal(f({ 'index.json': '{}', 'artefacts/a/1.0.0.json': 7 }), 'SHARE-TEXT');
  assert.ok(!JSON.stringify(parseShare(JSON.stringify({ format: 'studio-market-files/1', files: { 'index.json': 'SECRET', '/x': 'y' } }))).includes('SECRET'));
});

test('10 merging the one-file form gives the same result as merging the folder', { skip }, () => {
  const viaFile = parseShare(shareText(add()));
  assert.equal(viaFile.ok, true);
  assert.deepEqual(run(base(), viaFile.folder), run(base(), add()));
});

test('11 the command line, from the one file into a scratch copy: no manual renames, same bytes as the committed market', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'mkt-u12-'));
  try {
    const b = base();
    writeFileSync(join(dir, 'share.json'), shareText(add()));
    const into = join(dir, 'market');
    for (const [p, t] of Object.entries(b.files)) { mkdirSync(dirname(join(into, p)), { recursive: true }); writeFileSync(join(into, p), t); }
    writeFileSync(join(into, 'index.json'), b.indexText);
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts/merge-market.js'), '--ccis', CCIS, '--from-file', join(dir, 'share.json'), '--into', into], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /merged 22 artefact\(s\)/);
    assert.equal(readFileSync(join(into, 'index.json'), 'utf8'), head().indexText);
    assert.deepEqual(readFiles(into), head().files);
    const again = spawnSync(process.execPath, [join(ROOT, 'scripts/merge-market.js'), '--ccis', CCIS, '--from-file', join(dir, 'share.json'), '--into', into], { encoding: 'utf8' });
    assert.equal(again.status, 1); assert.match(again.stdout, /merge refused: 22 finding/);
    writeFileSync(join(dir, 'bad.json'), '{"format":"nope"}');
    const bad = spawnSync(process.execPath, [join(ROOT, 'scripts/merge-market.js'), '--ccis', CCIS, '--from-file', join(dir, 'bad.json'), '--into', into], { encoding: 'utf8' });
    assert.equal(bad.status, 1); assert.match(bad.stderr, /SHARE-FORMAT bad\.json/); assert.ok(!bad.stderr.includes(dir));
    assert.equal(spawnSync(process.execPath, [join(ROOT, 'scripts/merge-market.js'), '--ccis', CCIS], { encoding: 'utf8' }).status, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
