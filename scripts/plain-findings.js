// Plain-language text for the codes the Marketplace scripts print (plan row U2.5f). Prototype. Synthetic data only. Not for clinical use.
// Display only: the first line of every finding stays `<code> <path>`; one indented "in plain words" line is added the first time a code appears.
// Own text (plain/market-checks.json) first; then the Studio master copy (plain/plain-errors.json) for the families whose meaning is the same here:
//   C2-M-nnn  is the CCIS shared-library refusal M-nnn with a C2- prefix; S-nnn, CCIS-V<layer>-nnn and CCIS-C-nnn are used as they are.
// Studio's `R-` rule-form codes mean something else and are never looked up. No network, no clock. Wording is draft-unreviewed (U2.2, U2.6).
import { readFileSync } from 'node:fs';
import { parsePlainErrors, lookup } from './plain/plain-errors.js';

const read = (f) => JSON.parse(readFileSync(new URL(`./plain/${f}`, import.meta.url), 'utf8'));
export const OWN = parsePlainErrors(read('market-checks.json'));
export const MASTER = parsePlainErrors(read('plain-errors.json'));
if (OWN.errors || MASTER.errors) throw new Error(`plain-language files are not valid: ${[...(OWN.errors ?? []), ...(MASTER.errors ?? [])].join('; ')}`);
export const SHARED_CODE = /^(?:M-\d{3}|S-\d{3}|CCIS-V[1-8]-\d{3}|CCIS-C-\d{3})$/;

// { what, why, next } for a code, or null when there is no plain text for it (the finding is then printed as before).
export function plainFor(id) {
  if (typeof id !== 'string') return null;
  const e = lookup(OWN, id) ?? (/^C2-M-\d{3}$/.test(id) ? lookup(MASTER, id.slice(3)) : SHARED_CODE.test(id) ? lookup(MASTER, id) : undefined);
  return e ? { what: e.what, why: e.why, next: e.next } : null;
}

// The lines to print for a list of findings. Never prints more than the code and the path, plus fixed sentences.
export function formatFindings(findings) {
  const lines = [];
  const said = new Set();
  for (const f of findings) {
    lines.push(`${f.id} ${f.path}`);
    const p = said.has(f.id) ? null : plainFor(f.id);
    said.add(f.id);
    if (p) lines.push(`  in plain words: ${p.what} ${p.why} ${p.next}`);
  }
  return lines;
}
