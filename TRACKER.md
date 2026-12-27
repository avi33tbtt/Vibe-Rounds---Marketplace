# Tracker

Plan: [PLAN.md](PLAN.md). Prototype, synthetic data only.

## Rules
- One task per session, in order.
- Done means its check passed. Then tick it and add one line to the Log.
- Commit messages start with the task id.
- If a task turns out bigger than one session, split it here first.

## Next: H12b

Code meaning tasks. Plan: [HIERARCHY_PLAN.md](https://github.com/avi33tbtt/VibeRounds-Clinical-Analytics-App/blob/main/docs/HIERARCHY_PLAN.md). They come before U1; `HC` rows are the Case app, `HM1` is content; details are in the same plan. After H12c, continue with U1. Order across all apps: "Order across apps" in that plan.

| Done | ID | Repo | Task | Check |
|---|---|---|---|---|
| [x] | H01 | Cohort | Concept-set resolver over the loaded hierarchy | Fixture tree, two parents, cycle all correct |
| [x] | H02 | Cohort | Roll subtypes up inside the dx and pr views (off by default) | Off: same SQL; on: planted subtypes counted |
| [x] | H03 | Cohort | "Include subtypes" checkbox and "Codes used" panel | Browser check, on and off |
| [x] | H04 | Cohort | Compare exact and subtypes | Difference equals planted patients |
| [x] | H05a | Cohort | Include subtypes in disease modules | Module counts a planted subtype |
| [x] | H05b | Cohort | Same in pathways, or say on screen it stays exact | One test |
| [x] | H05c | Cohort | Same in the custom plain-English query | One test |
| [x] | H05d | Cohort | Same for cohort criteria (design first: raw SQL on tables) | One test |
| [x] | HC1 | Case | Hierarchy store and concept-set resolver | Copied check passes |
| [x] | HC2 | Case | Roll subtypes up in the case views (off by default) | Off: same SQL; planted subtype found |
| [x] | HC3 | Case | "Include subtypes" checkbox and "Codes used" | Browser check |
| [x] | HC4 | Case | Matching that bypasses the views | One test each |
| [x] | HM1 | All three | "Include subtypes" field in modules and profiles | Trial module counts a planted subtype |
| [x] | H06 | Cohort | RxNorm ingredient and brand relations | Ingredient finds its products only |
| [x] | H07 | Cohort | ICD-10 category and block roll-up | E11 finds E11.9 |
| [x] | H08 | Cohort | LOINC groups with unit guard | Same test groups; other units not compared |
| [x] | H09 | Cohort | Load SNOMED attribute relationships | Counts match fixture |
| [x] | H10 | Cohort | ECL subset engine | Hand-computed answers; unsupported syntax refused |
| [x] | H11 | Cohort | ECL box and saved concept sets | Browser check; same numbers after reload |
| [x] | H12a | Cohort | Match every coding: conditions and procedures in Run analytics | Local plus SNOMED coding found either way |
| [ ] | H12b | Cohort | Same for labs, medicines, allergies and immunizations | As H12a; a lab value counted once |
| [ ] | H12c | Cohort | Other readers of the code columns: find any coding, or say on screen | One test each |

Earlier tasks:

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
- 2026-12-27 H00: Added the hierarchy, relations and ECL plan (Cohort `docs/HIERARCHY_PLAN.md`) and tasks H01 to H12.
- 2026-12-27 H01: `concept-sets.js` in Cohort returns the codes under searched codes; not used by any screen yet. `npm run check:concepts` and `npm test` pass. Found: with PGlite installed, `pattern-builder-check.js` (skipped otherwise) fails on a missing `fhir_resource_id` column; also fails without H01.
- 2026-12-27 H00b: Checked Case, Patterns, Research Agent and VCEI for the same problem. Added HC1 to HC4 and HM1 here; Patterns P32, Research G1 to G4 and VCEI P11 in their own trackers.
- 2026-12-27 H02: `resolveScope({ match: 'subtypes' })` in Cohort rolls subtypes up in `dx` and `pr`; off by default with unchanged SQL. Record counts use one row per source record. `npm test` (without PGlite) and `npm run check:rollup` pass. No screen uses it yet. V1 and disease modules (H05) stay exact and say so. For H03: a rolled-up row keeps the subtype's display name under the parent code.
- 2026-12-27 H03: Cohort has an "Include subtypes" box for V2 to V5 (Run and Run all), a "Codes used" panel, saved in sessions; drill-down shows the recorded codes, and rolled-up rows now carry the parent's name. `subtypes-ui.check.py` (real PostgreSQL, demo hierarchy plus one made-up link) 20/20; `npm test` without PGlite, `check:rollup` and `check:concepts` pass. Comparisons, custom questions, disease modules and dashboards stay exact (H05).
- 2026-12-27 H04: "Compare exact / subtypes" button (V2 to V5) shows both results side by side and lists the extra patients with the recorded codes. `subtypes-ui.check.py` 37/37: difference is the planted patient in all four modes. `npm test`, `check:rollup` and `check:concepts` pass. The extra-patient list is counted over all records in scope, before an analytic's own date filters, and is saved with sessions.
- 2026-12-27 H05a: H05 split into H05a to H05d (four different matching paths). Disease modules now take "Include subtypes" with their own codes as anchors; ICD-10 prefixes still match. `npm test` (without PGlite), `check:rollup`, `check:disease`, `check:disease:parity` and `subtypes-ui.check.py` 41/41 pass. Module dashboards stay exact.
- 2026-12-27 H05b: Care pathways has its own "Include subtypes" box (diagram, patient drill-down, Output snapshot, "Codes used"). A record under the start code is not counted again as a later diagnosis. Patient trajectory and Care stages stay exact and say so. `npm test` (without PGlite), `check:rollup` and `subtypes-ui.check.py` 46/46 pass.
- 2026-12-27 H05c: Custom plain-English queries follow the "Include subtypes" box. They roll up under the condition and procedure codes the query names (built-in codes if it names none), keep recorded names when the query searches text, and warn with a number when records repeat under two codes. `npm test` (without PGlite), `check:rollup` and `subtypes-ui.check.py` 48/48 pass. Not tried with a live AI model.
- 2026-12-27 H05d: Cohort criteria stay exact (design note in `HIERARCHY_PLAN.md`): they are the user's own SQL and several screens read them. With the box on and a cohort with criteria, the result says so and points to "Include descendants" in the query builder. `npm test` (without PGlite), `check:rollup`, `check:concepts` and `subtypes-ui.check.py` 51/51 pass.
- 2026-12-27 HC1: Case `knowledge.js` has the `code_dict` tables, `code_edges` view, dictionary loader and helpers from Cohort `80afd2f`; `concept-sets.js` and its check are pinned byte copies. Copied check passes; load and resolve also tried on real PostgreSQL; `npm test` with a database 1722 pass, 4 skipped. Not used by any screen yet. Found: Case's server does not mount the `/api/snomed` or `/api/codedict` routes, so the app cannot load a hierarchy; decide this in HC2, before HC3's browser check. The new dictionary loader takes text only; the older hierarchy loader still reads any server path, so limit that before mounting.
- 2026-12-27 HC2: Case `buildScopedViews` takes `match` (from the new `case-match.js`) and rolls subtypes up in `dx` and `pr`; off by default with unchanged SQL. Rows carry `source_code` and `rid` (count records by `rid`). `npm test` with a database 1724 pass, 4 skipped. No screen uses it yet. Still open for HC3: mount the `/api/snomed/hierarchy` and `/api/codedict` routes with access and audit rules (owner to decide), and limit the server-path loader first.
- 2026-12-27 HC3: Case Templates panel has an "Include subtypes" box (Run template, Run everything that fits); results carry a "Codes used" table and notes, saved with outputs. Built-in catalog analytics roll up; V1, DM2/HTN, CKD and profile analytics stay exact and say so (HC4), as do other panels and reports. Fixed an HC2 fault: a searched code under another searched code was counted only under the broader one. `case-subtypes.check.py` (real PostgreSQL, browser) 99/99, including 85 catalog runs with subtypes; `npm test` with a database 1725 pass, 4 skipped. No upload routes were added (no owner decision), so the app still cannot load a hierarchy itself.
- 2026-12-27 HC4: Case matching outside the views. Built-in catalog analytics roll up; DM2/HTN, CKD and profile analytics, Expected versus done, Patterns and the criteria check (pattern blocks; other matches are refused) stay exact, the first five saying so in their results. `case-subtypes.check.py` 107/107 has a check for each; `npm test` with PostgreSQL 1725 pass, 4 skipped. Similar patients was not in the task and was not changed. The app still cannot load a hierarchy itself (see HC3).
- 2026-12-27 HM1: Cohort modules take `condition.match` and Case profiles `analytic.condition.match` (`subtypes` rolls up that condition with the box off; V1 stays exact and says so). A trial module and a trial profile count a planted subtype (`check:rollup`; Case `case-subtypes.check.py` 108/108). Cohort `npm test` (without PGlite), `check:concepts`, `check:disease` and parity pass; Case `npm test` with PostgreSQL 1725 pass, 4 skipped. The trials load the files directly, not through a Marketplace install. No published content uses the field yet, and the Marketplace check needed no change because it does not restrict these fields.
- 2026-12-27 H06: Cohort reads RxNorm links by relationship name and rolls up `rx` with "Include subtypes": an ingredient finds its generic, brand and combination products; brand names are kept from linking one ingredient to another. Analytics that count records or distinct drugs use the records as recorded; pathways keep medicines exact. `check:rollup` (made-up fixture), `check:concepts`, `check:disease`, parity and `npm test` (without PGlite) pass. Not tried on a real RXNREL.RRF or in a browser. Existing links must be loaded again with replace, then Initialize Schema. The Case app still reads RxNorm links the old way.
- 2026-12-27 H07: Cohort ICD-10 category, subcategory and block roll-up confirmed through the real loader (E11 finds E11.9; block E10-E14 finds E10 and E11). Fixed a loader loop that put a block under E10; custom queries can name a block. `check:rollup`, `check:concepts` and `npm test` (without PGlite) pass. Reload ICD-10 files with replace if blocks were loaded before. Not tried on a real release or in a browser; undotted codes do not roll up.
- 2026-12-27 H08: Cohort query builder and pattern blocks group LOINC codes with the same component, property, system and scale under "include descendants"; method and units shown; a value rule still compares one unit and lists the others. Analytics "Include subtypes" unchanged; Component Hierarchy file (optional) not done. `npm test`, `test:blocks`, `check:rollup` pass. `check:pbuilder` passes with its `pattern-compile-check` section skipped: that section already fails on a missing column (seen before H06). Loinc.csv must be loaded again. Not tried with a real release or in a browser. Open: the Case app still has the ICD-10 block parent bug fixed in Cohort at H07.
- 2026-12-27 H09: the Cohort RF2 relationships loader keeps active non "is a" relationships in `snomed_attr`; reload with replace replaces them, clearing the hierarchy clears them, and the status route reports the count (not shown on screen). `check:rollup` (made-up rows) and `npm test` pass. Not tried on a real release. The relationships file must be loaded again.
- 2026-12-27 H10: Cohort `ecl.js` turns the ECL subset into one parameterised query over `snomed_isa` and `snomed_attr`; other features are refused by name. `ecl.test.js` (in `npm test`, which passes) and `check:ecl` (made-up fixture on PGlite) pass. Not wired to a screen (H11, which should add a statement timeout) and not tried on a real release.
- 2026-12-27 H11: ECL box in the Cohort code picker: preview with patient counts, save by name, use the codes. `ecl-ui.check.py` 7/7 (saved set gives the same numbers after reload), `code-picker-modal.check.py`, `npm test` and `test:blocks` pass. The browser check drove the query builder, not a pattern block, with sign-in off; made-up data. Deleting a saved set has a route but no button. H12 is marked "decide first" in the plan.
- 2026-12-27 H12a: H12 split into H12a to H12c; owner chose to match every coding. Cohort catalog analytics and disease modules (V2 to V5) find a condition or procedure by any of its codes, preferred SNOMED CT then ICD-10 for listing; read from the stored JSON, so batches already imported are covered and numbers change there only for records with several codes. `check:codings` (166 runs: same results with a local code before or after SNOMED as without it), import and search through a running server on PostgreSQL, `check:rollup`, `check:concepts`, `check:disease`, parity, `check:ecl` and `npm test` (without PGlite) pass. Also fixed: a tie at the last place in condition incidence now breaks by code. `check:disease:e2e` fails in text mode, with identical output without this change. Not tried in a browser beyond the note's text, or on real data. The Case app still reads the first coding only; no task added.
