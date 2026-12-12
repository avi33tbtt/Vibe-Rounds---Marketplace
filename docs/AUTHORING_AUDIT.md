# Authoring audit (S17.01)

> **PROTOTYPE. Synthetic data only. Not for clinical use.** Written 2026-12-13 from the three repos as they stand (Marketplace `main`, Studio `main`, CCIS `main`), read by file listing, script headers and `grep`. Nothing was run and nothing in those repos was changed. Part of EMR programme row S17.01; the route it recommends is written up in S17.02.

## 1. What each tool can author today

| Content the EMR engine and the packs use | Studio (static page) | CCIS | Marketplace scripts | In practice |
|---|---|---|---|---|
| Contextual element, **CCIS format** (`artefacts/`) | yes: edit, validate, publish bundle | defines the format | `merge-market.js`, `check-market.js` | Studio, then pull request |
| Pathway, **CCIS format** | yes: compose, attach analytics | defines the format | same | Studio, then pull request |
| Rule pack (`missing`, `conflicting`) | yes | defines the format | same | Studio, then pull request |
| Encyclopedia element (`encyclopedia/encyclopedia-element/`) | **no** (no code names it) | no | `element-schema.js` checks it | JSON typed by hand |
| Relation set (`signals`, `measuredBy`, `requires`, `when`) | **no** | no | `relation-schema.js`, `check-relations.js` | JSON typed by hand |
| Trajectory definition (pathway as steps, the EMR's S12.10 and S14 form) | **no** | no | `trajectory-schema.js` | JSON typed by hand |
| Form (`encyclopedia/form`) | **no** | no | `form-schema.js` | JSON typed by hand (VCF has its own form builder, released forms come in by `import-vcf-forms.js`) |
| Analytics spec | **no** | no | `analytics-spec-schema.js` | JSON typed by hand |
| Case profile and Case pathway for a disease (`authored/case/`) | no | no | registered in `import-fhir.js` (`AUTHORED_CASE_DISEASES`, `PATHWAY_CODES`, `TOPICS`) | JSON by hand **plus an edit to the import script** |
| Cohort module (`authored/cohort/`) | no | no | same registration | JSON by hand plus an edit to the import script |
| Disease pack (`packs/<id>/pack.json`) | no | no | `pack-schema.js`, `check-pack.js`, `pack-cases.js` (generated cases) | JSON by hand; cases generated |
| Review status and named reviewer | no | no | `check-governance.js` reads it | a file edit by a person; review notes written by hand (`docs/REVIEW_*.md` in the EMR repo) |

**Reading of the table.** There are two content families. Studio and CCIS author the **CCIS family** (`artefacts/`, `index.json`). The EMR engine, VCF and the packs read the **encyclopedia family** (`encyclopedia/`, `packs/`, `authored/`). Nothing in Studio or CCIS code mentions the encyclopedia types (checked with `grep` for `encyclopedia`, `relation-set` and `trajectory-definition`; Studio's own `PLAN.md` lists the encyclopedia only as a roadmap item, and its D1 says native CCIS is the internal format). The Marketplace holds the schemas and checks for the encyclopedia family, but no tool writes those files.

## 2. Gaps (what blocks "clinical need to installed content")

| # | Gap | Effect |
|---|---|---|
| 1 | No tool writes encyclopedia elements, relation sets, trajectories, forms or specs | every new element or relation is JSON typed by hand; the schema checkers only refuse afterwards |
| 2 | Studio does not know the encyclopedia family | the one authoring UI cannot make what the EMR engine reads |
| 3 | A new disease needs a code edit in `import-fhir.js` (three tables) | authoring a disease is not content-only (S12.12b, S12.13a each did this) |
| 4 | A relation can end only in something listed in `index.json`; an authored Case pathway is not (S12.13b found this) | a signal to the snake bite pathway could not be written; the pack lists it as a part instead |
| 5 | No author-side preview: seeing content in the EMR needs `npm run content:install` and `EMR_CONTEXT_DEMO=1` by hand | no quick loop from draft to "what the encounter shows" |
| 6 | `author-suggestions.js` only advises (unused, thin pathway, shared code, old dependency); it writes nothing and does not check design consistency | an element without unit, or a relation with no test case, is found late or not at all (S17.03) |
| 7 | Review is a manual file edit plus a hand-written note; no record of who reviewed what | everything stays draft; nothing marks a reviewer on the owner's behalf |
| 8 | Generated cases exist per pack, but no per-relation or per-element case | "every relation has cases" cannot be checked yet |
| 9 | Codes are typed from general knowledge; no terminology release is loaded | all codes unverified until S10 |
| 10 | Seven tests pin counts and lists (FHIR package, slice edges, element and relation-set totals, install entries, one context case) | adding one element and one relation set fails them until the numbers are edited (found by the S17.02 scratch run) |

## 3. Recommended route (one)

**Marketplace-first, by file, with the existing checkers as the gate.** The author writes the encyclopedia file in `encyclopedia/` (or `authored/` and `packs/` for a disease) from a worked example, runs the Marketplace checks, installs the folder into a local EMR with demo mode on, looks at the encounter, then asks for review and opens the pull request.

Why this one: the schemas, checkers, packs and the EMR loader already exist and are tested; Studio would need a second editor for five new types and a bridge between two formats, which is a large decision (CCIS-native versus encyclopedia, Studio D1). The cost is that authoring stays by hand; S17.02 makes that safe by writing the steps down with an example per type, and S17.03 adds the missing consistency check.

Steps to write in S17.02: need, draft the file from an example, `check-*` scripts, test cases, preview in the EMR, named clinician review, publish (pull request, CI, merge by the owner).

**Not recommended now:** extending Studio to the encyclopedia family (large; revisit after S17.02 shows which type hurts most) and a new authoring web page.

## 4. Decisions taken (tell me to change)
- The route above, on the owner's "do next" without a choice.
- Gap 3 (code edit per disease) and gap 4 (relation ends) are left as they are; only noted.
