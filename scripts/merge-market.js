// Marketplace merge (row C16). Prototype. Synthetic data only. Not for clinical use.
//   node scripts/merge-market.js --ccis <ccis-checkout> --from <market-folder>
//   node scripts/merge-market.js --ccis <ccis-checkout> --from-file <studio-market-files.json>   (the one file the Studio downloads, task U1.2)
//   either form takes --into <market-folder> (default: this repo)
// Adds the artefacts of another market folder (for example CCIS market-ecosystem/) to this repo and rewrites index.json
// with the CCIS code, so the index stays sorted. Only new files are written; a released file is never touched.
// No network. Never prints artefact text: only a rule id and a path.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { readFiles } from './check-market.js';
import { formatFindings } from './plain-findings.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

// The Studio one-file download (format `studio-market-files/1`) as a market folder in memory. Copy of Studio src/publish-share.js parseShare:
// keep the two in step. Returns { ok: true, folder: { indexText, files } } or { ok: false, id } (a rule id, never file text).
const SHARE_FORMAT = 'studio-market-files/1';
const SHARE_PATH = /^artefacts\/[a-z0-9][a-z0-9.-]*\/[0-9][0-9A-Za-z.+-]*\.json$/;
export function parseShare(text) {
  let j;
  try { j = JSON.parse(text); } catch { return { ok: false, id: 'SHARE-JSON' }; }
  if (!j || typeof j !== 'object' || Array.isArray(j) || j.format !== SHARE_FORMAT) return { ok: false, id: 'SHARE-FORMAT' };
  if (!j.files || typeof j.files !== 'object' || Array.isArray(j.files)) return { ok: false, id: 'SHARE-FILES' };
  const names = Object.keys(j.files);
  if (names.length > 5000) return { ok: false, id: 'SHARE-TOO-MANY' };
  if (typeof j.files['index.json'] !== 'string') return { ok: false, id: 'SHARE-NO-INDEX' };
  const files = {};
  for (const n of names) {
    if (n !== 'index.json' && !SHARE_PATH.test(n)) return { ok: false, id: 'SHARE-PATH' };
    if (typeof j.files[n] !== 'string') return { ok: false, id: 'SHARE-TEXT' };
    if (n !== 'index.json') files[n] = j.files[n];
  }
  return { ok: true, folder: { indexText: j.files['index.json'], files } };
}

// Pure. base and add are { indexText, files }. Returns { ok: true, indexText, added: { path: text } } or { ok: false, findings }.
export function mergeMarkets(base, add, { loadMarket, indexText }) {
  const b = loadMarket(base);
  if (!b.ok) return { ok: false, findings: [{ id: 'MERGE-LOAD-BASE', path: 'index.json' }] };
  const a = loadMarket(add);
  if (!a.ok) return { ok: false, findings: [{ id: 'MERGE-LOAD-ADD', path: 'index.json' }] };
  const findings = [];
  const held = new Set(b.market.index.entries.map((e) => `${e.id}@${e.version}`));
  for (const e of a.market.index.entries) {
    if (held.has(`${e.id}@${e.version}`)) findings.push({ id: 'MERGE-DUP', path: e.path });
    else if (e.path in b.market.files && b.market.files[e.path] !== a.market.files[e.path]) findings.push({ id: 'MERGE-PATH-DIFF', path: e.path });
  }
  if (findings.length > 0) return { ok: false, findings };
  const market = { index: { format: b.market.index.format, entries: [...b.market.index.entries, ...a.market.index.entries] }, files: { ...b.market.files, ...a.market.files } };
  const merged = indexText(market);
  const again = loadMarket({ indexText: merged, files: market.files });
  if (!again.ok) return { ok: false, findings: [{ id: 'MERGE-LOAD-RESULT', path: 'index.json' }] };
  const added = {};
  for (const e of a.market.index.entries) added[e.path] = a.market.files[e.path];
  return { ok: true, indexText: merged, added };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
  const ccis = arg('--ccis');
  const from = arg('--from');
  const fromFile = arg('--from-file');
  const into = arg('--into') ? resolve(arg('--into')) : ROOT;
  if (!ccis || (!from && !fromFile) || (from && fromFile)) { console.error('usage: merge-market.js --ccis <dir> (--from <market-folder> | --from-file <studio-market-files.json>) [--into <market-folder>]'); process.exit(2); }
  const { loadMarket, indexText } = await import(pathToFileURL(join(resolve(ccis), 'ccis-market.js')).href);
  const folder = (root) => ({ indexText: readFileSync(join(root, 'index.json'), 'utf8'), files: readFiles(root) });
  let add;
  if (fromFile) {
    const s = parseShare(readFileSync(resolve(fromFile), 'utf8'));
    if (!s.ok) { for (const line of formatFindings([{ id: s.id, path: fromFile.split(/[\\/]/).pop() }])) console.error(line); console.log('merge refused: 1 finding(s)'); process.exit(1); }
    add = s.folder;
  } else add = folder(resolve(from));
  const r = mergeMarkets(folder(into), add, { loadMarket, indexText });
  if (!r.ok) { for (const line of formatFindings(r.findings)) console.error(line); console.log(`merge refused: ${r.findings.length} finding(s)`); process.exit(1); }
  for (const [p, t] of Object.entries(r.added)) { mkdirSync(dirname(join(into, p)), { recursive: true }); writeFileSync(join(into, p), t); }
  writeFileSync(join(into, 'index.json'), r.indexText);
  console.log(`merged ${Object.keys(r.added).length} artefact(s)`);
}
