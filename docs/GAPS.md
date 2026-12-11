# Slice demo and gap list (Encyclopedia 8.4, S7.10d)

> **PROTOTYPE. Synthetic data only. Not for clinical use.** Written 2026-12-11. Read with `node scripts/slice-e2e.js`, which runs the slice end to end and ends with the list of steps that are not real. Nothing here is reviewed. The programme tracker is `program/TRACKER.md` in https://github.com/avi33tbtt/Vibe-Rounds---EMR; "Row" below is a row there.

## What works (checked by the run)
- **Content:** 30 elements (19 with a code of their own, 11 composites), 5 relation sets (one for the slice, `core.slice-relations`, 14 relations), 1 analytics spec, 1 trajectory, 1 form, 4 terminology records, 1 decision-support package, 1 CQL library. All draft.
- **Author and validate:** every file passes its schema; the relation check has no error or warning; every coded element has a code in the system its kind expects.
- **Publish:** the encyclopedia index, install list and catalog are current and their checksums verify.
- **Project:** the native and FHIR packages are current (the FHIR package holds 13 ObservationDefinition and 19 ValueSet resources).
- **Internal use:** a made-up type 2 diabetes patient with an HbA1c and a creatinine gets 8 elements suggested; with drafts hidden, none.
- **Analytics:** the one spec reads and gives ready, partial, missing correctly for made-up code sets.

## What is draft
Everything. No element, relation, crosswalk, spec, package or form has a named reviewer. Every code was typed from general knowledge and never checked against a LOINC, SNOMED CT or RxNorm release. Demo codes carry the version `demo-1`.

## What is missing
| # | Gap | Row |
|---|---|---|
| 1 | **Terminology:** no real SNOMED CT, LOINC or RxNorm release is loaded; every code is unverified; licence and accounts not yet obtained | S0.10, S10.01 to S10.03 |
| 2 | **Review:** no named clinical reviewer for the 12 slice elements, the older elements, the 14 slice relations or the crosswalks (ICD-10 crosswalks are all draft) | S7.10c |
| 3 | **Review of the older relations:** the fever, HbA1c and metabolic-risk relation sets, and the three demo forms, are not reviewed | S5.02 |
| 4 | **Released VCF forms:** none published under `fhir/vcf/`, so VCF has nothing released to list | S5.03, S7.07b, S7.07c, S5.17c |
| 5 | **FHIR validator:** the HL7 validator was not run (no jar here); the FHIR output is checked only against this repo's own projection. The run shows `project` as NOT REAL | S7.06e |
| 6 | **CQL compile:** the CQL library has never been compiled (needs the Java translator); no app runs CQL | S7.05c2 |
| 7 | **EMR asking VCF for suggestions:** the route lives in other repos and is not run by this repo's run. The run shows `external suggestion` as NOT REAL (only the Marketplace side, field mapping by code, is run) | S5.14, S5.12 |
| 8 | **Feedback:** no suggestion response log and no feedback to authors; the run shows `feedback` as NOT REAL | Later (Encyclopedia 6.4, 6.5; not scheduled, no row) |
| 9 | **No relation to the three medicines** (metformin, lisinopril, amlodipine): a signal from a condition to a medicine would read as a prescribing prompt and the format has no other kind. They are named by no relation | S7.10c (owner to say if a different link is wanted); no build row |
| 10 | **Analytics:** only one spec exists (`dm.hba1c-recency`); 17 coded elements feed no analytics spec | no row (added here; owner to decide whether more specs are wanted, CCIS side builds analytics) |
| 11 | **Relations the format cannot say:** diabetes or hypertension to a Case analytic or to a Cohort disease module; the fever pathway cannot be a relation end yet | S5.12b, S5.12c, S5.12d, S7.11 |
| 12 | **Case cannot install specs** from the Marketplace like pathways (it reads a byte-identical copy, `market-copy/`) | S7.09b3 (owner question), S3.10 |
| 13 | **External connector** (CDS Hooks / FHIR API from the Marketplace): decision whether to drop it | S7.09e |
| 14 | **Old pathways** are not converted to the trajectory format | S7.05b |
| 15 | **`check-market --ccis`** has not been run on the slice here (needs the CCIS checkout; CI has it); the GitHub CI result for the slice commits was not checked | S7.12d, S5.17d |
| 16 | **Tests:** the slice rows S7.10a1 to a5 and S7.10b1 to b3 are built but not tested by `run tests` | S7.10a1 to S7.10a5, S7.10b1 to S7.10b3 |

## How to read the run
`node scripts/slice-e2e.js` prints each step as `pass`, `FAIL` or `NOT REAL`, and ends with `Not real yet: ...`. It exits 1 only when a step fails. A `NOT REAL` step is never counted as a pass.
