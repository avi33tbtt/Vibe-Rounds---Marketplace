// Marketplace refresh (row G0b, ED-192). Prototype. Synthetic data only. Not for clinical use.
//   node scripts/refresh-market.js --ccis <ccis-checkout> --from <market-folder>
// Like merge-market.js, but a held id and version whose file differs is replaced when both entries are `draft`.
// Writes root refresh.json (exact SHA-256 before and after) for the CI allowlist (G0a). No network; prints no artefact text.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { readFiles } from './check-market.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const sha = (t) => createHash('sha256').update(t).digest('hex');
const REASON = 'G0b: rebuilt after phase E (ED-192)';

// Pure. base and from are { indexText, files }. Returns { ok: true, indexText, replaced, added, refresh } or { ok: false, findings }.
export function planRefresh(base, from, { loadMarket, indexText }) {
  const b = loadMarket(base);
  if (!b.ok) return { ok: false, findings: [{ id: 'REFRESH-LOAD-BASE', path: 'index.json' }] };
  const a = loadMarket(from);
  if (!a.ok) return { ok: false, findings: [{ id: 'REFRESH-LOAD-FROM', path: 'index.json' }] };
  const held = new Map(b.market.index.entries.map((e) => [`${e.id}@${e.version}`, e]));
  const findings = [], replaced = {}, added = {}, refresh = [], swap = new Map(), fresh = [];
  for (const e of a.market.index.entries) {
    const old = held.get(`${e.id}@${e.version}`);
    if (!old) { added[e.path] = a.market.files[e.path]; fresh.push(e); continue; }
    const was = b.market.files[old.path], now = a.market.files[e.path];
    if (e.path !== old.path || e.type !== old.type) findings.push({ id: 'REFRESH-ID', path: e.path });
    else if (was === now) continue;
    else if (old.status !== 'draft' || e.status !== 'draft') findings.push({ id: 'REFRESH-NOT-DRAFT', path: e.path });
    else { replaced[e.path] = now; swap.set(old.path, e); refresh.push({ path: e.path, from: sha(was), to: sha(now), reason: REASON }); }
  }
  if (findings.length > 0) return { ok: false, findings };
  const market = { index: { format: b.market.index.format, entries: [...b.market.index.entries.map((e) => swap.get(e.path) ?? e), ...fresh] }, files: { ...b.market.files, ...replaced, ...added } };
  const text = indexText(market);
  if (!loadMarket({ indexText: text, files: market.files }).ok) return { ok: false, findings: [{ id: 'REFRESH-LOAD-RESULT', path: 'index.json' }] };
  refresh.sort((x, y) => (x.path < y.path ? -1 : 1));
  return { ok: true, indexText: text, replaced, added, refresh };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
  const ccis = arg('--ccis'), from = arg('--from');
  if (!ccis || !from) { console.error('usage: refresh-market.js --ccis <dir> --from <market-folder>'); process.exit(2); }
  const { loadMarket, indexText } = await import(pathToFileURL(join(resolve(ccis), 'ccis-market.js')).href);
  const folder = (root) => ({ indexText: readFileSync(join(root, 'index.json'), 'utf8'), files: readFiles(root) });
  const r = planRefresh(folder(ROOT), folder(resolve(from)), { loadMarket, indexText });
  if (!r.ok) { for (const f of r.findings) console.error(`${f.id} ${f.path}`); console.log(`refresh refused: ${r.findings.length} finding(s)`); process.exit(1); }
  for (const [p, t] of Object.entries({ ...r.replaced, ...r.added })) { mkdirSync(dirname(join(ROOT, p)), { recursive: true }); writeFileSync(join(ROOT, p), t); }
  writeFileSync(join(ROOT, 'index.json'), r.indexText);
  writeFileSync(join(ROOT, 'refresh.json'), `${JSON.stringify({ refresh: r.refresh }, null, 2)}\n`);
  console.log(`replaced ${Object.keys(r.replaced).length}, added ${Object.keys(r.added).length}`);
}
