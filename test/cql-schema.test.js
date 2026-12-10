'use strict';
// Encyclopedia chunk 4.3 (second half): CQL library records. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { validateCqlLibrary, checkCqlAgainstElements } = require('../scripts/cql-schema');
const { load } = require('../scripts/graph-queries');

const file = path.join(__dirname, '..', 'encyclopedia', 'cql-library', 'core.fever-check', '0.1.0.json');
const good = () => JSON.parse(fs.readFileSync(file, 'utf8'));
const { elements } = load();
const errs = r => validateCqlLibrary(r).errors.join(' | ');
const chk = r => checkCqlAgainstElements(r, elements).join(' | ');

test('the draft CQL record is valid and agrees with its elements; compiled is never claimed', () => {
  const r = good();
  assert.deepStrictEqual(validateCqlLibrary(r), { ok: true, errors: [] });
  assert.deepStrictEqual(checkCqlAgainstElements(r, elements), []);
  assert.strictEqual(r.compiled, 'not-checked');
});

test('planted shape faults are each refused', () => {
  let r = good(); r.compiled = 'ok'; assert.match(errs(r), /cannot be made/);
  r = good(); r.language = 'elm'; assert.match(errs(r), /must be "cql"/);
  r = good(); r.source = ''; assert.match(errs(r), /must be the CQL text/);
  r = good(); r.source = 'x'.repeat(20001); assert.match(errs(r), /at most 20000/);
  r = good(); r.libraryName = 'bad name'; assert.match(errs(r), /CQL identifier/);
  r = good(); r.dependencies.push(r.dependencies[0]); assert.match(errs(r), /listed twice/);
  r = good(); r.governance.reviewer = 'x'; assert.match(errs(r), /only a reviewed library/);
  r = good(); r.extra = 1; assert.match(errs(r), /not a field of this schema/);
});

test('planted faults in the CQL text are each reported', () => {
  const edit = (a, b) => { const r = good(); assert.ok(r.source.includes(a)); r.source = r.source.replace(a, b); return chk(r); };
  assert.match(edit("library FeverCheck", 'library Other'), /header names library Other/);
  assert.match(edit("version '0.1.0'", "version '9.9.9'"), /header version is 9.9.9/);
  assert.match(edit("version '0.1.0'\n", "version '0.1.0'\ninclude Other version '1'\n"), /"include" is not supported/);
  assert.match(edit("'http://loinc.org'", "'http://hl7.org/fhir/sid/icd-10'"), /ICD-10 is a crosswalk/);
  assert.match(edit("'386661006'", "'111111'"), /not an anchor code of any listed element/);
  assert.match(edit('from "LOINC" display', 'from "NOPE" display'), /not a declared codesystem/);
  assert.match(edit("'8310-5' from \"LOINC\" display 'Body temperature'", "'8310-5' from \"LOINC\" display 'Body temperature'\ncode \"Extra\": '39156-5' from \"LOINC\""), /not an anchor code of any listed element/);
  const r = good(); r.dependencies[0].version = '9.9.9'; assert.match(chk(r), /core.fever 9.9.9 not found/);
});

test('a code that only appears in a comment does not count', () => {
  const r = good(); r.source = r.source.replace(`code "Fever": '386661006' from "SNOMED" display 'Fever'`, `// code "Fever": '386661006' from "SNOMED"`);
  assert.match(chk(r), /element core.fever is listed but none of its codes is used/);
});

test('the index refuses a CQL record whose text disagrees with its elements', () => {
  const { build } = require('../scripts/build-encyclopedia-index');
  const orig = fs.readFileSync(file);
  try {
    const r = good(); r.source = r.source.replace("'386661006'", "'111111'"); fs.writeFileSync(file, JSON.stringify(r, null, 2));
    assert.ok(build().problems.some(m => /not an anchor code/.test(m)));
  } finally { fs.writeFileSync(file, orig); }
  assert.deepStrictEqual(build().problems, []);
});
