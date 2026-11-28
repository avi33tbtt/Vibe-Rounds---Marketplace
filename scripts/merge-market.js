// Marketplace merge (row C16). Prototype. Synthetic data only. Not for clinical use.
//   node scripts/merge-market.js --ccis <ccis-checkout> --from <market-folder>
// Adds the artefacts of another market folder (for example CCIS market-ecosystem/) to this repo and rewrites index.json
// with the CCIS code, so the index stays sorted. Only new files are written; a released file is never touched.
// No network. Never prints artefact text: only a rule id and a path.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { readFiles } from './check-market.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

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
  if (!ccis || !from) { console.error('usage: merge-market.js --ccis <dir> --from <market-folder>'); process.exit(2); }
  const { loadMarket, indexText } = await import(pathToFileURL(join(resolve(ccis), 'ccis-market.js')).href);
  const folder = (root) => ({ indexText: readFileSync(join(root, 'index.json'), 'utf8'), files: readFiles(root) });
  const r = mergeMarkets(folder(ROOT), folder(resolve(from)), { loadMarket, indexText });
  if (!r.ok) { for (const f of r.findings) console.error(`${f.id} ${f.path}`); console.log(`merge refused: ${r.findings.length} finding(s)`); process.exit(1); }
  for (const [p, t] of Object.entries(r.added)) { mkdirSync(dirname(join(ROOT, p)), { recursive: true }); writeFileSync(join(ROOT, p), t); }
  writeFileSync(join(ROOT, 'index.json'), r.indexText);
  console.log(`merged ${Object.keys(r.added).length} artefact(s)`);
}
