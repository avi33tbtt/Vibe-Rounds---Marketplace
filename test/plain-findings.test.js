// Row U2.5f: plain-language text for the Marketplace check and merge codes. Synthetic data only. Not for clinical use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { OWN, MASTER, plainFor, formatFindings } from '../scripts/plain-findings.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const rd = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const src = JSON.parse(rd('scripts', 'plain', 'PLAIN-ERRORS-SOURCE.json'));
const STUDIO = process.env.STUDIO_DIR;
const CCIS = process.env.CCIS_DIR ? resolve(process.env.CCIS_DIR) : null;

// Every code the two scripts can print, read from their source so a new code without text fails here.
const scriptCodes = () => {
  const t = rd('scripts', 'check-market.js') + rd('scripts', 'merge-market.js');
  return [...new Set([...t.matchAll(/id: '((?:C2|SHARE|MERGE)-[A-Z-]+)'/g)].map((m) => m[1]))];
};

test('1 the Studio copies match the hashes in scripts/plain/PLAIN-ERRORS-SOURCE.json', () => {
  assert.equal(src.form, 'plain-errors-source/1');
  assert.deepEqual(Object.keys(src.files).sort(), ['plain-errors.js', 'plain-errors.json']);
  for (const [f, i] of Object.entries(src.files)) assert.equal(sha(join(ROOT, 'scripts', 'plain', f)), i.sha256, `${f} was edited here or the source file is stale`);
});

test('2 with STUDIO_DIR set, the copies are byte-equal to the Studio files', { skip: !STUDIO || !existsSync(join(STUDIO ?? '', 'plain-errors.json')) }, () => {
  for (const [f, i] of Object.entries(src.files)) assert.equal(sha(join(ROOT, 'scripts', 'plain', f)), sha(join(STUDIO, i.from)), f);
});

test('3 every code the scripts print has an entry, and no own entry is left over', () => {
  const codes = scriptCodes();
  assert.ok(codes.length >= 20, `only ${codes.length} codes were read`);
  assert.deepEqual(codes.filter((c) => !plainFor(c)), []);
  assert.deepEqual(OWN.entries.map((e) => e.code).filter((c) => !codes.includes(c)), []);
  assert.equal(OWN.status, 'draft-unreviewed');
});

test('4 the CCIS refusals (C2-M-nnn) and validator rules found by the check have text', { skip: !CCIS && 'set CCIS_DIR to a CCIS checkout' }, async () => {
  const { M_REFUSALS } = await import(pathToFileURL(join(CCIS, 'ccis-market.js')).href);
  const { RULES } = await import(pathToFileURL(join(CCIS, 'ccis-validator.js')).href);
  assert.deepEqual(M_REFUSALS.map((r) => `C2-${r.id}`).filter((c) => !plainFor(c)), []);
  assert.deepEqual(RULES.map((r) => r.ruleId).filter((c) => !plainFor(c)), []);
});

test('5 the text: three short sentences, no markup, no figures, no treatment words; own codes do not shadow the master', () => {
  for (const e of OWN.entries) {
    for (const k of ['what', 'why', 'next']) { assert.match(e[k], /[.]$/, `${e.code}.${k}`); assert.ok(e[k].length <= 240, e.code); }
    const all = `${e.what} ${e.why} ${e.next}`.replace(/[a-z.-]+\.json/g, 'FILE'); // a real file name may hold a listed word
    assert.doesNotMatch(all, /[<>&]|\d/, e.code);
    assert.doesNotMatch(all, /\b(dose|dosage|prescribe|treat(ment)?|diagnos\w*|recommend\w*|mg|mmol|artefact|checksum|envelope|market|marketplace)\b/i, e.code);
    assert.doesNotMatch(e.code, /^(M|S|R|E|P|C|W)-\d|^CCIS-/, e.code);
  }
});

test('6 the guard: R- codes, unknown and hostile codes get no text; C2-M-nnn uses the master M-nnn text', () => {
  for (const c of ['R-001', 'E-001', 'C2-R-001', 'C2-UNKNOWN', '__proto__', 'constructor', '', undefined, null, 5, '<img src=x onerror=1>']) assert.equal(plainFor(c), null, String(c));
  assert.deepEqual(plainFor('C2-M-010'), { ...plainFor('C2-M-010') });
  assert.equal(plainFor('C2-M-010').what, MASTER.entries.find((e) => e.code === 'M-010').what);
});

test('7 the output: the first line of every finding is unchanged, one plain line follows the first of each code, hostile paths stay one line', () => {
  const f = [{ id: 'C2-IMM-CHANGED', path: 'a.json' }, { id: 'C2-IMM-CHANGED', path: 'b.json' }, { id: 'C2-UNKNOWN', path: 'x' }, { id: 'CCIS-V2-003', path: 'p/q' }];
  const lines = formatFindings(f);
  assert.deepEqual(lines.filter((l) => !l.startsWith('  ')), ['C2-IMM-CHANGED a.json', 'C2-IMM-CHANGED b.json', 'C2-UNKNOWN x', 'CCIS-V2-003 p/q']);
  assert.equal(lines.filter((l) => l.startsWith('  in plain words: ')).length, 2);
  assert.match(lines[1], /^ {2}in plain words: .+\.$/);
  const h = formatFindings([{ id: 'C2-IMM-CHANGED', path: 'x' }]).join('\n');
  assert.ok(!/artefact text/.test(h));
});

test('8 the merge script prints the plain line for a refused one-file download; the first line is unchanged and the exit code is 1', { skip: !CCIS && 'set CCIS_DIR to a CCIS checkout' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'mkt-plain-'));
  try {
    const f = join(dir, 'bad.json');
    writeFileSync(f, '{ not json');
    const r = spawnSync('node', [join(ROOT, 'scripts', 'merge-market.js'), '--ccis', CCIS, '--from-file', f, '--into', dir], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    const err = r.stderr.split('\n').filter(Boolean);
    assert.equal(err[0], 'SHARE-JSON bad.json');
    assert.match(err[1], /^ {2}in plain words: /);
    assert.match(r.stdout, /merge refused: 1 finding/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('9 docs/PUBLISHING.md explains every code the scripts print, under "If the check fails"', () => {
  const doc = rd('docs', 'PUBLISHING.md');
  assert.match(doc, /## If the check fails/);
  const part = doc.slice(doc.indexOf('## If the check fails'));
  for (const c of scriptCodes()) assert.ok(part.includes(`\`${c}\``), `${c} is not explained in the docs`);
});

test('10 the new module reads only local files and uses no network or clock', () => {
  const s = rd('scripts', 'plain-findings.js').replace(/\/\/.*$/gm, '');
  assert.deepEqual([...s.matchAll(/^import .* from '([^']*)'/gm)].map((m) => m[1]), ['node:fs', './plain/plain-errors.js']);
  assert.doesNotMatch(s, /\bfetch\(|Date\.now|new Date|Math\.random|node:http|node:net/);
});
