#!/usr/bin/env node
'use strict';
// Encyclopedia chunk 5.3 (S7.06e): structural check of the generated FHIR package against the FHIR R4 model. PROTOTYPE. Synthetic data only. Not for clinical use.
// WHAT THIS IS: each generated resource is read with the R4 Java model bundled in the HL7 validator jar and written back out (scripts/fhir-roundtrip/RoundTrip.java).
// The model drops anything that is not an R4 element in that place, so a difference between input and output is a structural error (an element R4 does not have,
// a misplaced element) and an unreadable file or wrong value type is a parse failure.
// WHAT THIS IS NOT: the full HL7 validator. It does not check profiles, invariants, terminology or code validity. The full validator needs the R4 core package from
// packages.fhir.org, which was not reachable where this was built, so "validates with the HL7 validator" is NOT claimed.
//   node scripts/check-fhir-structure.js [--jar <validator_cli.jar>]      (or env VALIDATOR_JAR; Java 11+ on the path)
//   exit 0 clean, 1 structural errors, 2 not run (no jar or no Java): never reported as a pass
//   diffDropped(input, output) -> [path]   pure: what the input has that the output lacks, or where a value changed
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SECTIONS = ['observationDefinitions', 'valueSets', 'planDefinitions', 'libraries', 'measures'];

function diffDropped(a, b, at = '') {
  const out = [];
  if (Array.isArray(a)) {
    a.forEach((x, i) => { if (Array.isArray(b) && i < b.length) out.push(...diffDropped(x, b[i], `${at}[${i}]`)); else out.push(`${at}[${i}]`); });
  } else if (a !== null && typeof a === 'object') {
    for (const k of Object.keys(a)) { if (b === null || typeof b !== 'object' || !(k in b)) out.push(`${at}.${k}`); else out.push(...diffDropped(a[k], b[k], `${at}.${k}`)); }
  } else if (a !== b) out.push(`${at} changed ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
  return out;
}

function resourcesOf(pkg) { return SECTIONS.flatMap(k => (pkg[k] || [])); }

function checkFhirStructure(pkg, jar, run = spawnSync) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fhir-struct-'));
  const inDir = path.join(dir, 'in'), outDir = path.join(dir, 'out');
  fs.mkdirSync(inDir);
  const files = resourcesOf(pkg).map(r => { const f = path.join(inDir, `${r.resourceType}-${r.id}.json`); fs.writeFileSync(f, JSON.stringify(r)); return f; });
  const r = run('java', ['-cp', jar, path.join(__dirname, 'fhir-roundtrip', 'RoundTrip.java'), outDir, ...files], { encoding: 'utf8' });
  if (r.error || (r.status !== 0 && r.status !== 1)) return { ran: false, message: `could not run Java: ${r.error ? r.error.message : (r.stderr || '').split('\n')[0]}` };
  const problems = [];
  for (const line of (r.stdout || '').split('\n').filter(l => l.startsWith('PARSE-FAIL'))) problems.push(line);
  for (const f of files) {
    const o = path.join(outDir, path.basename(f));
    if (!fs.existsSync(o)) { if (!problems.some(p => p.includes(f))) problems.push(`${path.basename(f)}: no output`); continue; }
    for (const d of diffDropped(JSON.parse(fs.readFileSync(f, 'utf8')), JSON.parse(fs.readFileSync(o, 'utf8')))) problems.push(`${path.basename(f)}: ${d} is not valid FHIR R4 here`);
  }
  fs.rmSync(dir, { recursive: true, force: true });
  return { ran: true, checked: files.length, problems };
}

module.exports = { diffDropped, resourcesOf, checkFhirStructure };

if (require.main === module) {
  const args = process.argv.slice(2);
  const ji = args.indexOf('--jar');
  const jar = ji >= 0 ? args[ji + 1] : process.env.VALIDATOR_JAR;
  if (!jar || !fs.existsSync(jar)) { console.error('NOT RUN: no validator jar (pass --jar or set VALIDATOR_JAR; the jar is validator_cli.jar from the hapifhir/org.hl7.fhir.core releases). This is not a pass.'); process.exit(2); }
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'encyclopedia', 'projections', 'fhir', 'package.json'), 'utf8'));
  const r = checkFhirStructure(pkg, jar);
  if (!r.ran) { console.error(`NOT RUN: ${r.message}. This is not a pass.`); process.exit(2); }
  for (const p of r.problems) console.log(`ERROR ${p}`);
  console.log(`fhir structure: ${r.checked} resources read with the R4 model, ${r.problems.length} errors (the full HL7 validator was NOT run)`);
  process.exit(r.problems.length ? 1 : 0);
}
