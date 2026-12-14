#!/usr/bin/env node
'use strict';
// S7.01 (integration EMR-1): coding coverage report for fhir/. PROTOTYPE. Synthetic data only. Not for clinical use.
// Stack coding rule (VCC V-024): SNOMED CT for conditions, LOINC for labs and vital signs, RxNorm for drugs; ICD-10 is a read-side crosswalk only.
// For every package file under fhir/ (profiles, pathways, modules) this lists the code systems it uses and flags:
//   violation  condition-without-snomed   a `condition.codes` list that has no SNOMED code (it matches by ICD-10 or local code only)
//   violation  only-icd-or-local          the package has codes, and none of them is SNOMED, LOINC or RxNorm
//   note       icd-crosswalk              ICD-10 codes present (allowed, but only beside a SNOMED code)
//   note       terms-only                 the package matches by words (`terms`, `appliesWhen.conditions`) with no code at all
//   note       no-codes                   the package names no code (a composite or a pathway that only points at analytics)
// Matching is by code, never by words: a package that matches only by words is reported, not judged. No network, no clock.
//   node scripts/coding-coverage.js [fhirDir] [--json]      exit 1 when there is a violation
const fs = require('fs');
const path = require('path');

const NAMES = { SNOMED: 'SNOMED', ICD10: 'ICD10', LOINC: 'LOINC', RXNORM: 'RxNorm' };
const system = (s) => { const k = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return NAMES[k] || (k ? 'local:' + String(s) : 'local:(none)'); };
const GOOD = new Set(['SNOMED', 'LOINC', 'RxNorm']);

// Every code a package names: { system, code, where }.
function codesOf(node, where = '', out = []) {
  if (Array.isArray(node)) { node.forEach((x, i) => codesOf(x, `${where}[${i}]`, out)); return out; }
  if (!node || typeof node !== 'object') return out;
  if (typeof node.code === 'string' && node.code && 'system' in node) out.push({ system: system(node.system), code: node.code, where });
  if (typeof node.loinc === 'string') out.push({ system: 'LOINC', code: node.loinc, where: where + '.loinc' });
  if (Array.isArray(node.rxnorm)) node.rxnorm.forEach((c) => out.push({ system: 'RxNorm', code: String(c), where: where + '.rxnorm' }));
  for (const k of Object.keys(node)) if (k !== 'code' || typeof node.code === 'object') codesOf(node[k], where ? `${where}.${k}` : k, out);
  return out;
}

function reportFor(file, pkg) {
  const codes = codesOf(pkg);
  const systems = {};
  for (const c of codes) systems[c.system] = (systems[c.system] || 0) + 1;
  const findings = [];
  const cond = pkg && pkg.condition && Array.isArray(pkg.condition.codes) ? pkg.condition.codes.map((c) => system(c.system)) : null;
  if (cond && !cond.includes('SNOMED')) findings.push({ level: 'violation', code: 'condition-without-snomed', message: 'condition codes have no SNOMED CT code (systems: ' + [...new Set(cond)].join(', ') + ')' });
  if (codes.length && !codes.some((c) => GOOD.has(c.system))) findings.push({ level: 'violation', code: 'only-icd-or-local', message: 'every code is ICD-10 or local (systems: ' + Object.keys(systems).join(', ') + ')' });
  if (systems.ICD10) findings.push({ level: 'note', code: 'icd-crosswalk', message: systems.ICD10 + ' ICD-10 code(s); allowed as a crosswalk beside SNOMED CT only' });
  const words = (pkg && pkg.condition && pkg.condition.terms) || (pkg && pkg.appliesWhen && pkg.appliesWhen.conditions);
  if (!codes.length && Array.isArray(words) && words.length) findings.push({ level: 'note', code: 'terms-only', message: 'matches by words only (' + words.length + ' terms), no code' });
  else if (!codes.length) findings.push({ level: 'note', code: 'no-codes', message: 'names no code' });
  return { file, key: pkg && pkg.key, codes: codes.length, systems, findings };
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && e.name === 'vcf' && path.basename(dir) === 'fhir') return [];   // S7.07b: released VCF forms are Questionnaires, not profile, pathway or module packages
    if (e.isDirectory() && e.name === 'rules' && path.basename(dir) === 'modules') return [];   // S34.08d3: Cohort rule packs hold numbers for their module; they are not packages
    return e.isDirectory() ? walk(p) : e.name.endsWith('.json') && e.name !== 'manifest.json' ? [p] : [];
  }).sort();
}

// S7.13: a Case pathway file is a byte copy of the Case app's template and carries words only. Its draft condition codes are in
// fhir/manifest.json (case.pathways[].appliesWhen.codes), so they are read from there and added to the package before it is judged.
function manifestPathwayCodes(fhirDir) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(fhirDir, 'manifest.json'), 'utf8'));
    return new Map(((m.case && m.case.pathways) || []).map((p) => [p.id, (p.appliesWhen && p.appliesWhen.codes) || []]));
  } catch (e) { return new Map(); }
}

function coverage(fhirDir) {
  const root = path.resolve(fhirDir, '..');
  const pcodes = manifestPathwayCodes(fhirDir);
  const load = (f) => {
    const pkg = JSON.parse(fs.readFileSync(f, 'utf8'));
    const rel = path.relative(fhirDir, f).split(path.sep).join('/');
    const m = /^case\/pathways\/([^/]+)\.json$/.exec(rel);
    const extra = m && pcodes.get(m[1]);
    return extra && extra.length && pkg.appliesWhen ? { ...pkg, appliesWhen: { ...pkg.appliesWhen, codes: extra } } : pkg;
  };
  const packages = walk(fhirDir).map((f) => reportFor(path.relative(root, f).split(path.sep).join('/'), load(f)));
  const violations = packages.flatMap((p) => p.findings.filter((x) => x.level === 'violation').map((x) => ({ file: p.file, ...x })));
  return { packages, violations };
}

function text(r) {
  const out = [];
  for (const p of r.packages) {
    out.push(`${p.file}: ${p.codes} codes (${Object.entries(p.systems).map(([k, v]) => k + ' ' + v).join(', ') || 'none'})`);
    for (const f of p.findings) out.push(`  ${f.level.toUpperCase()} ${f.code}: ${f.message}`);
  }
  out.push(`${r.packages.length} packages, ${r.violations.length} violation(s)`);
  return out.join('\n');
}

module.exports = { coverage, reportFor, codesOf };

if (require.main === module) {
  const args = process.argv.slice(2);
  const r = coverage(args.find((a) => !a.startsWith('--')) || path.join(__dirname, '..', 'fhir'));
  console.log(args.includes('--json') ? JSON.stringify(r, null, 2) : text(r));
  process.exit(r.violations.length ? 1 : 0);
}
