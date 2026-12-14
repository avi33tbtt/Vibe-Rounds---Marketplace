// Marketplace check (row C2). Prototype. Synthetic data only. Not for clinical use.
//   node scripts/check-market.js --ccis <ccis-checkout> [--base <git-ref>] [--signature off|check|require]
// Reads this repo's index.json and artefacts/, runs the CCIS loader and the eight-layer validator, and with --base
// refuses any change to a released file. No network. Never prints artefact text: only a rule id and a path.
// --signature (G4c, ED-207; S25.05b): off ignores signatures (default); check verifies index.sig.json and release.sig.json when present; require demands both (release tags).
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { formatFindings } from './plain-findings.js';
import { checkRelease } from './release-sign.js';

const { listFindings } = createRequire(import.meta.url)('./build-install-list.js');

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

const sha = (t) => createHash('sha256').update(t).digest('hex');
// Members of an index entry a refresh may change (G0a, ED-192). Everything else, including status, must stay equal.
const REFRESHABLE = ['checksum', 'references', 'provides', 'requires', 'validation', 'warnings'];
const strip = (e) => JSON.stringify(Object.fromEntries(Object.entries(e ?? {}).filter(([k]) => !REFRESHABLE.includes(k)).sort(([a], [b]) => (a < b ? -1 : 1))));

// Pure. base and head are { indexText, files }. Adds are allowed; a released file never changes, goes or moves.
// allow is the refresh.json list [{ path, from, to, reason }]: an exact-checksum exception for draft files only (ED-192).
export function checkImmutable(base, head, allow = []) {
  const findings = [];
  const entries = (t) => { try { return JSON.parse(t).entries ?? []; } catch { return null; } };
  const b = base.indexText ? entries(base.indexText) : [];
  const h = entries(head.indexText);
  const listed = new Map((allow ?? []).map((a) => [a.path, a]));
  const refreshed = new Set();
  for (const [path, text] of Object.entries(base.files ?? {})) {
    if (!(path in head.files)) { findings.push({ id: 'C2-IMM-DELETED', path }); continue; }
    if (head.files[path] === text) continue;
    const a = listed.get(path);
    const draft = (b ?? []).find((e) => e.path === path)?.status === 'draft';
    if (!a || !draft) findings.push({ id: 'C2-IMM-CHANGED', path });
    else if (sha(text) !== a.from || sha(head.files[path]) !== a.to) findings.push({ id: 'C2-IMM-REFRESH', path });
    else refreshed.add(path);
  }
  if (b === null || h === null) return [...findings, { id: 'C2-IMM-INDEX', path: 'index.json' }];
  const now = new Map(h.map((e) => [e.path, e]));
  for (const e of b) {
    const n = now.get(e.path);
    const same = refreshed.has(e.path) ? n && strip(n) === strip(e) : n && JSON.stringify(n) === JSON.stringify(e);
    if (!same) findings.push({ id: 'C2-IMM-ENTRY', path: e.path });
  }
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

// S5.17d: the install list (install-list.json) that VCF, Case and Cohort read. Local files only; a finding carries a rule id and a path, never file text.
export function checkInstallList({ root = ROOT } = {}) {
  const RULES = [
    { kind: 'missing', id: 'C2-LIST-MISSING' }, { kind: 'invalid', id: 'C2-LIST-INVALID' }, { kind: 'stale', id: 'C2-LIST-STALE' },
    { kind: 'source', id: 'C2-LIST-SOURCE' }, { kind: 'file-missing', id: 'C2-LIST-FILE-MISSING' },
    { kind: 'checksum', id: 'C2-LIST-CHECKSUM' }, { kind: 'slice-missing', id: 'C2-LIST-SLICE-MISSING' },
    { kind: 'slice-checksum', id: 'C2-LIST-SLICE-CHECKSUM' },
  ];
  return listFindings(root).map((f) => ({ id: RULES.find((r) => r.kind === f.kind).id, path: f.path }));
}

// Pure over the files it reads. mode is off | check | require. Findings carry a rule id and a path that names the CCIS-S code only:
// no key text and no signature text is ever put in a finding (G4c).
export async function checkSignature({ ccis, root = ROOT, mode = 'off' }) {
  if (mode === 'off') return [];
  const sigPath = join(root, 'index.sig.json');
  if (!existsSync(sigPath)) return mode === 'require' ? [{ id: 'C2-SIG-MISSING', path: 'index.sig.json' }] : [];
  const readJson = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return undefined; } };
  const signature = readJson(sigPath);
  const trusted = existsSync(join(root, 'trusted-keys.json')) ? readJson(join(root, 'trusted-keys.json')) : undefined;
  if (trusted === undefined) return [{ id: 'C2-SIG-TRUSTED-LIST', path: 'trusted-keys.json' }];
  if (signature === undefined) return [{ id: 'C2-SIG-INVALID', path: 'index.sig.json CCIS-S-004' }];
  const { loadMarket } = await import(pathToFileURL(join(ccis, 'ccis-market.js')).href);
  const { verifySignature } = await import(pathToFileURL(join(ccis, 'ccis-sign.js')).href);
  const loaded = loadMarket({ indexText: readFileSync(join(root, 'index.json'), 'utf8'), files: readFiles(root) });
  if (!loaded.ok) return [{ id: 'C2-SIG-INVALID', path: 'index.sig.json CCIS-S-003' }];
  const r = verifySignature({ market: loaded.market, signature, trusted });
  if (r.ok) return [];
  return r.refusal.code === 'CCIS-S-009' ? [{ id: 'C2-SIG-TRUSTED-LIST', path: 'trusted-keys.json' }] : [{ id: 'C2-SIG-INVALID', path: `index.sig.json ${r.refusal.code}` }];
}

const REL_CODES = {
  'REL-UNSIGNED': { id: 'C2-REL-UNSIGNED' },
  'REL-SIG-INVALID': { id: 'C2-REL-SIG-INVALID' },
  'REL-KEY-NOT-TRUSTED': { id: 'C2-REL-KEY-NOT-TRUSTED' },
  'REL-INVALID': { id: 'C2-REL-INVALID' },
  'REL-LIST-TAMPERED': { id: 'C2-REL-LIST-TAMPERED' },
  'REL-FILE-TAMPERED': { id: 'C2-REL-FILE-TAMPERED' },
};

// S25.05b: the release signature (release.json over the list files). require: always, so a release without it fails. check: only when one is there.
// release.json is made only when a release is signed, so an ordinary push (mode off) never compares it with newer content.
export function checkReleaseSignature({ root = ROOT, mode = 'off' } = {}) {
  if (mode === 'off') return [];
  if (mode === 'check' && !existsSync(join(root, 'release.json')) && !existsSync(join(root, 'release.sig.json'))) return [];
  return checkRelease({ root }).map((f) => ({ ...REL_CODES[f.id], path: f.path }));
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
  const mode = arg('--signature') ?? 'off';
  if (!ccis || !['off', 'check', 'require'].includes(mode)) { console.error('usage: check-market.js --ccis <dir> [--base <ref>] [--signature off|check|require]'); process.exit(2); }
  const findings = await checkMarket({ ccis });
  findings.push(...checkInstallList());
  findings.push(...await checkSignature({ ccis, mode }));
  findings.push(...checkReleaseSignature({ mode }));
  const ref = arg('--base');
  if (ref) {
    const rp = join(ROOT, 'refresh.json');
    const allow = existsSync(rp) ? (JSON.parse(readFileSync(rp, 'utf8')).refresh ?? []) : [];
    findings.push(...checkImmutable(baseOf(ref), { indexText: readFileSync(join(ROOT, 'index.json'), 'utf8'), files: readFiles(ROOT) }, allow));
  }
  for (const line of formatFindings(findings)) console.error(line);   // row U2.5f: one plain-words line after the first finding of each code
  console.log(findings.length === 0 ? 'market check passed' : `market check failed: ${findings.length} finding(s)`);
  process.exit(findings.length === 0 ? 0 : 1);
}
