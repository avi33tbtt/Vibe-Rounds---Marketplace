// Marketplace check (row C2). Prototype. Synthetic data only. Not for clinical use.
//   node scripts/check-market.js --ccis <ccis-checkout> [--base <git-ref>]
// Reads this repo's index.json and artefacts/, runs the CCIS loader and the eight-layer validator, and with --base
// refuses any change to a released file. No network. Never prints artefact text: only a rule id and a path.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, relative, sep } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

const walk = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? walk(p) : [p];
});

// Files of a market folder as { 'artefacts/<id>/<version>.json': text }. Anything not .json is reported by the caller.
export function readFiles(root) {
  const dir = join(root, 'artefacts');
  const out = {};
  if (!existsSync(dir)) return out;
  for (const p of walk(dir)) out[relative(root, p).split(sep).join('/')] = readFileSync(p, 'utf8');
  return out;
}

// Pure. base and head are { indexText, files }. Adds are allowed; a released file never changes, goes or moves.
export function checkImmutable(base, head) {
  const findings = [];
  for (const [path, text] of Object.entries(base.files ?? {})) {
    if (!(path in head.files)) findings.push({ id: 'C2-IMM-DELETED', path });
    else if (head.files[path] !== text) findings.push({ id: 'C2-IMM-CHANGED', path });
  }
  const entries = (t) => { try { return JSON.parse(t).entries ?? []; } catch { return null; } };
  const b = base.indexText ? entries(base.indexText) : [];
  const h = entries(head.indexText);
  if (b === null || h === null) return [...findings, { id: 'C2-IMM-INDEX', path: 'index.json' }];
  const now = new Map(h.map((e) => [e.path, JSON.stringify(e)]));
  for (const e of b) if (now.get(e.path) !== JSON.stringify(e)) findings.push({ id: 'C2-IMM-ENTRY', path: e.path });
  return findings;
}

export async function checkMarket({ root = ROOT, ccis, files, indexText }) {
  const { loadMarket } = await import(pathToFileURL(join(ccis, 'ccis-market.js')).href);
  const { validateArtefact } = await import(pathToFileURL(join(ccis, 'ccis-validator.js')).href);
  const findings = [];
  files = files ?? readFiles(root);
  indexText = indexText ?? readFileSync(join(root, 'index.json'), 'utf8');
  for (const path of Object.keys(files)) if (!path.endsWith('.json')) findings.push({ id: 'C2-NOT-JSON', path });
  const loaded = loadMarket({ indexText, files });
  if (!loaded.ok) return [...findings, { id: `C2-${loaded.refusal.id}`, path: loaded.refusal.detail ? `${loaded.refusal.detail.id}@${loaded.refusal.detail.version}` : 'index.json' }];
  const docs = Object.values(files).map((t) => JSON.parse(t));
  for (const e of loaded.market.index.entries) {
    const doc = JSON.parse(files[e.path]);
    const r = validateArtefact(doc, { known: docs });
    for (const d of r.diagnostics.filter((x) => x.severity === 'error')) findings.push({ id: d.ruleId, path: `${e.path}${d.path ?? ''}` });
    if (e.validation?.outcome !== 'passed') findings.push({ id: 'C2-ENTRY-NOT-PASSED', path: e.path });
  }
  return findings;
}

function baseOf(ref, root = ROOT) {
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
  let indexText = '';
  try { indexText = git('show', `${ref}:index.json`); } catch { /* no index at the base */ }
  const files = {};
  for (const p of git('ls-tree', '-r', '--name-only', ref, '--', 'artefacts').split('\n').filter(Boolean)) files[p] = git('show', `${ref}:${p}`);
  return { indexText, files };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
  const ccis = arg('--ccis');
  if (!ccis) { console.error('usage: check-market.js --ccis <dir> [--base <ref>]'); process.exit(2); }
  const findings = await checkMarket({ ccis });
  const ref = arg('--base');
  if (ref) findings.push(...checkImmutable(baseOf(ref), { indexText: readFileSync(join(ROOT, 'index.json'), 'utf8'), files: readFiles(ROOT) }));
  for (const f of findings) console.error(`${f.id} ${f.path}`);
  console.log(findings.length === 0 ? 'market check passed' : `market check failed: ${findings.length} finding(s)`);
  process.exit(findings.length === 0 ? 0 : 1);
}
