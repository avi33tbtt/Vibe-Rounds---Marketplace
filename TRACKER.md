# Tracker

Plan: [PLAN.md](PLAN.md). Prototype, synthetic data only.

## Rules
- One task per session, in order.
- Done means its check passed. Then tick it and add one line to the Log.
- Commit messages start with the task id.
- If a task turns out bigger than one session, split it here first.

## Next: MAP01

## Code mapping (current priority)
Task detail and rules: [SEMANTIC_MAPPING_PLAN.md](https://github.com/avi33tbtt/VibeRounds-Clinical-Analytics-App/blob/main/docs/SEMANTIC_MAPPING_PLAN.md). Read that section before starting. After MAP18, resume U1 in the table below.

| Done | ID | Repo | Task | Check |
|---|---|---|---|---|
| [ ] | MAP01 | Cohort | Keep every coding and unit on import | Local and LOINC codings both kept; old batches migrate |
| [ ] | MAP02 | Cohort | Source code profiler | Counts match planted data |
| [ ] | MAP03 | Cohort | Mapping registry with versions and history | History per change; approval needs target and reviewer |
| [ ] | MAP04 | Cohort | Load OMOP (Athena) vocabulary files | ICD-10 code resolves to a standard concept |
| [ ] | MAP05 | Cohort | Candidate mappings without AI; Usagi CSV | Each candidate says why |
| [ ] | MAP06 | Cohort | Clinical validation of candidates | Vague glucose code is flagged, not made specific |
| [ ] | MAP07 | Cohort | Mapping review screen | Browser check of each action |
| [ ] | MAP08 | Cohort | AI-assisted candidates (proposals only) | Invented code is rejected |
| [ ] | MAP09 | Cohort | Analytics use approved mappings (switch) | Switch off: numbers unchanged |
| [ ] | MAP10 | Cohort | Mapping quality dashboard | Code and event coverage match a planted registry |
| [ ] | MAP11 | Cohort | FHIR to OMOP structural export | Row counts and required columns on fixtures |
| [ ] | MAP12 | Cohort | OMOP concepts and domain routing | Concept domain picks the table; unmapped is 0 |
| [ ] | MAP13 | Cohort | Context preservation check | Refuted and family history not exported as conditions |
| [ ] | MAP14 | Cohort | Mapping change impact on cohorts and care gaps | Predicted difference reproduced |
| [ ] | MAP15 | Cohort | Anomaly flags for suspicious mappings | Planted bad mappings flagged |
| [ ] | MAP16 | Cohort | Claims procedure and diagnosis check | Planted mismatches found; amounts add up |
| [ ] | MAP17 | Cohort | Measured accuracy against a gold set | Matches hand calculation |
| [ ] | MAP18 | Cohort | Own concept registry (owner decides first) | Decision recorded |

## Earlier tasks (resume after MAP18)

| Done | ID | Repo | Task | Check |
|---|---|---|---|---|
| [x] | B1 | Case | Run tests and the app against this repo; list failures | Test results recorded; a pathway installs, switches on and off |
| [x] | B2 | Cohort | Same for Cohort | Test results recorded; a module installs, switches on and off |
| [x] | B3 | Case, Cohort | Fix or retire `market-copy-sync --check` (its source files were removed here) | No test or command expects the removed files |
| [x] | B4 | Cohort | Remove the parked note pointing to M19 in the deleted EMR repo; drop other dead links to deleted repos in all apps | Search for the deleted repo names; only history notes remain |
| [x] | L1 | Cohort | Reload disease modules when one is installed, switched or removed | Analytics list changes with no restart; test added |
| [x] | L2 | Cohort | Generator list follows the same reload | Off disease is refused by the generator at once |
| [x] | L3 | Case | Check whether Case needs a restart; fix if it does | Same checks as L1 and L2 |
| [x] | F1 | Case, Cohort | Fix the tests that already failed before the slimming (see Log, B1 and B2) | Both test commands pass |
| [x] | D1 | Marketplace | Group catalog entries by disease (Case part, Cohort part) | `catalog.json` updated; apps still load it |
| [x] | D2 | Case | Show one entry per disease with its switch | Switch turns the disease's pathway and profile on and off together |
| [x] | D3 | Cohort | Same for Cohort | Switch turns the module and rule pack on and off together |
| [ ] | U1 | Case, Cohort | Each entry lists its analytics and the synthetic data it generates | Text matches what actually appears |
| [ ] | E1 | Case | For each disease: on, generate, run analytics, off | No empty result without a stated reason |
| [ ] | E2 | Cohort | Same, including `dm2-htn` with `dm2` and `htn` | Same |
| [ ] | A1 | Marketplace | Write how to add a disease; script updates manifest sizes and checksums | A trial disease is added by following the document only |
| [ ] | A2 | Marketplace | Check content shape in CI (required fields, generator, catalog matches files) | CI fails on a deliberately broken file |

## Log
- 2026-12-22: Repo slimmed to Case and Cohort content; plan and tracker added. Old state: tag `pre-slim-2026-12-22`.
- 2026-12-22 B1: Case, with PostgreSQL: 13 tests fail (12 without a database), none caused by the slimming; 4 skipped. Pathway install, off and on work on the running app.
- 2026-12-22 B2: Cohort: all test commands pass except `node synthetic.js --selftest` ("default-only options do not change the ABDM format yet"), which also fails with the old Marketplace. Module install, off and on work on the running app.
- 2026-12-22 B3: `market-copy-sync.js --check` now verifies each app's own copy; the copy-from-Marketplace commands and their tests are removed.
- 2026-12-22 B4: Notes pointing to the deleted EMR repo now point here. Older history documents and provenance records still name deleted repos.
- 2026-12-22 L1: Cohort applies install, off, on and remove without a restart. Checked on a running server and in `market-reload.test.js`. Not checked in a browser.
- 2026-12-22 L2: Cohort refuses the generator for an off disease at once, dm2 and htn included, and the page list updates without reload. Checked in `market-reload.test.js` and in a headless browser on a running server.
- 2026-12-22 L3: Case already re-read pathways, profiles and generators; fixed the profile-made `<disease>-review` analytics (built only at start) and the page lists. Checked on a running server with PostgreSQL in a headless browser.
- 2026-12-22 F1: Both `npm test` commands pass (Case with PostgreSQL: 1740 pass, 4 skipped for want of the EMR repo or a cohort checkout). The failures were out-of-date tests and pin, not app faults. Page tests now allow one stored flag, the AI on/off switch.
- 2026-12-22 D1: `catalog.json` has a `diseases` list (8 diseases, each with a Case part and a Cohort part; fever and snake bite are Case only), built by `scripts/catalog-diseases.js`. Existing sections unchanged. Both apps' loaders read it.
- 2026-12-22 D2: Case's Marketplace card shows one entry per disease; install, on, off and remove change its pathway and profile in one saved step. Checked in tests and in a headless browser on a running server.
- 2026-12-22 D3: Cohort's card shows one entry per disease. The rule pack was already part of the installed item; added a test for it, the `dm2-htn` dependency text, and removed the outdated restart note. `market-use.check.py` still expected a restart and was updated (56/56).
- 2026-12-26: Added MAP01 to MAP18 (code mapping and FHIR to OMOP) ahead of U1. No code changed.
