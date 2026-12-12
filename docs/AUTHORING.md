# Authoring an element and a relation (S17.02)

> **PROTOTYPE. Synthetic data only. Not for clinical use.** Written 2026-12-13. The route is the one recommended in `docs/AUTHORING_AUDIT.md`: write the file by hand, let the Marketplace scripts check it, look at it in the EMR, get a named clinician to review it, publish by pull request. Every command below was run on a scratch copy of this repo (one new element, one new relation set) and passed; the scratch files were not kept. Nothing here marks content reviewed.

Run everything from the repo root with Node 22. There is no `package.json`; each script is `node scripts/<name>.js`.

## 0. The seven steps
1. Need: say in one line what the content is for.
2. Draft: write the JSON file from an example.
3. Check: build the generated files, run the checks.
4. Test cases: show that it does what you meant.
5. Preview in the EMR: install the folder, turn on demo mode, look at an encounter.
6. Review: a named clinician, never you on their behalf.
7. Publish: pull request, CI, the owner merges.

## 1. Need
Write one sentence before any file: "When <something is recorded>, ask for <element>" or "name <element> with this code and unit". If the sentence needs a verb like "order", "treat" or "diagnose", stop: a relation is a prompt to measure or follow a pathway, never an order or a diagnosis.

## 2. Draft
Files live at `encyclopedia/<type>/<id>/<version>.json`. The id is lower case and dotted (`core.demo-pulse`). A released file never changes; a fix is a new version (`docs/PUBLISHING.md`). Start every new file as `draft`.

**An element** (`encyclopedia/encyclopedia-element/core.demo-pulse/0.1.0.json`). Copy `core.body-temperature` and change:
```json
{ "format": "vibe-encyclopedia-element/1", "type": "encyclopedia-element",
  "id": "core.demo-pulse", "version": "0.1.0", "name": "Pulse rate",
  "definition": "A measured pulse rate. Synthetic, not reviewed.",
  "kind": "observation", "status": "draft",
  "value": { "valueType": "quantity", "unit": "/min", "plausibleRange": { "low": 20, "high": 250 } },
  "anchor": { "fhirResource": "Observation", "fhirPath": "Observation.valueQuantity",
    "codes": [ { "system": "http://loinc.org", "code": "8867-4", "version": "demo-1" } ] },
  "governance": { "provenance": "Who wrote it, when, from what. Code from general knowledge, not checked against a LOINC release.",
    "license": "Code reference only; no terminology content copied." } }
```
- `value.valueType` is one of `quantity`, `coded`, `boolean`, `text`, `date-time`. A quantity needs a UCUM `unit` and a `plausibleRange`; the EMR refuses a value outside it.
- A symptom has `kind: "condition"` and no `value` (the EMR records it as a complaint); today only `core.fever` and `snake.bite` are treated as symptoms (EMR `src/context/field.js`).
- A code carries `"version": "demo-1"` until a real release is loaded (S10). Say in `provenance` that it is unchecked. Never write a code you cannot name a source for as verified.

**A relation** (`encyclopedia/relation-set/core.demo-pulse-relations/0.1.0.json`). Copy `core.fever-relations` and keep one relation:
```json
{ "format": "vibe-encyclopedia-relation-set/1", "type": "relation-set",
  "id": "core.demo-pulse-relations", "version": "0.1.0", "name": "Pulse relations", "status": "draft",
  "governance": { "provenance": "Who, when, why.", "license": "Synthetic demo content; no terminology content copied." },
  "relations": [ { "id": "fever-signals-pulse", "relationType": "signals",
    "from": { "kind": "element", "id": "core.fever" }, "to": { "kind": "element", "id": "core.demo-pulse" },
    "rationale": "Draft, synthetic, not reviewed: a recorded fever may call for a pulse rate. A prompt to measure, not a diagnosis.",
    "source": "authored", "reviewStatus": "draft", "version": "0.1.0" } ] }
```
- `relationType` is `signals`, `measuredBy` or `requires`. A `when` block (see `core.fever-relations`) can hold it back, for example "no value in 7 days".
- Both ends must exist: an element in `encyclopedia/`, or a pathway listed in `index.json`. An authored Case pathway is not listed, so a relation cannot end in it (gap 4 of the audit).
- For a form end (`measuredBy`), the form may be held outside this repo; the checker only notes it.

## 3. Check
Build the generated files, in this order, then run the checks. Each builder without `--check` writes; with `--check` it only compares.
```
node scripts/build-encyclopedia-index.js
node scripts/check-relations.js
node scripts/check-dependencies.js
node scripts/check-governance.js
node scripts/build-native-package.js
node scripts/build-fhir-package.js
node scripts/build-slices.js
node scripts/build-install-list.js
node scripts/build-catalog.js
node scripts/build-rules-pack.js
```
Then confirm nothing is stale: run the same builders with `--check`, then `node scripts/coding-coverage.js`, `node scripts/check-pack.js --all` and `node --test test/*.test.js`. These are the steps CI runs (`.github/workflows/ci.yml`). `check-market.js --ccis <ccis-dir>` also runs in CI and needs a CCIS checkout.

Expect and read: `0 error(s), 0 warning(s)` from the relation and dependency checks; "unverified" lines for draft codes are normal, not faults.

**Known trouble (found by the scratch run).** Adding one element and one relation set made 7 tests fail, because they pin counts and lists: the FHIR package counts, the slice edges, the number of elements, relation sets and install entries, and one context-driven case. Update each pinned number in the same commit and say so in the pull request. This is gap 10 of the audit; S17.03 should replace such pins where it can.

## 4. Test cases
- For a **whole disease pack**: `node scripts/check-pack.js --all` runs the pack's generated cases (`packs/<id>/cases/`, made by `scripts/pack-cases.js`); set `EMR_DIR` to an EMR clone to also run the EMR import checker on them.
- For **one relation**: there is no case tool yet (gap 8). Write the case by hand as a small test next to `test/relations-authored.test.js`: one record where the relation should fire, one where it should not (for example the temperature was taken yesterday), and say what you expect. S17.03 aims to check that every relation has such a case.

## 5. Preview in the EMR
In an EMR checkout (needs PostgreSQL, see its README):
```
npm run content:install -- <path to this Marketplace folder> content/installed
EMR_CONTEXT_DEMO=1 node scripts/serve.js
```
`content:install` verifies every file against `index.json` and `install-list.json` and refuses a changed file without installing anything. Draft content shows only with `EMR_CONTEXT_DEMO=1`. Sign in, open a chart, start an encounter, record the trigger (for example a fever complaint), press **Workspace**: the element should be asked for, with its unit and range, and leave the list once saved. If it does not show, the screen says why in words; do not read "nothing to do" as success.

## 6. Review
A named clinician reads the element (name, code, unit, range) and the relation (rationale, window, `when`). The reviewer writes a short note (see `docs/REVIEW_S5_02.md` and `docs/REVIEW_S7_10c.md` in the EMR repo for the shape) and the reviewer's name goes into the new version's `governance`. Because a released file never changes, review is a new version with `reviewStatus: "reviewed"`. **Do not set `reviewed` yourself on someone's behalf**; until a person is named, the content stays draft and the EMR shows it only in demo mode.

## 7. Publish
Branch, add the files and the regenerated ones, open a pull request, wait for CI to be green, ask someone who is not the author to read it (`CONTRIBUTING.md`); the owner merges. Details and the immutability rules: `docs/PUBLISHING.md`.

## Done when (S17.02)
The owner authors one element and one relation by following this page, ending with the element asked for in the EMR Workspace. If a step does not work as written, say which; that is a fix to this page.
