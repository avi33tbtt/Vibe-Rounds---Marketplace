# Plan: one content repo for Case and Cohort analytics

**Prototype. Synthetic data only. Not for clinical use.**

## Goal
A user opens either app, sees the diseases this repo offers, and switches them on or off. On gives that disease's analytics and its synthetic data generator. Off removes both.

## Decision (2026-12-22)
Improve this repo; do not start a new one. It already has `fhir/case/` and `fhir/cohort/`, and both apps are connected to it.

## What exists today (from reading the code, not from running the apps)
- Both apps sync from this repo, verify checksums, and install items.
- Only items that are on are used. A disease that is off or removed has no generator.
- All profiles and modules carry a generator except `dm2-htn`, which combines two diseases.
- Cohort applies an on/off change at once (since task L1).

## Where things live
| What | Where |
|---|---|
| Case pathways and profiles (with generator) | this repo, `fhir/case/` |
| Cohort modules and rule packs (with generator) | this repo, `fhir/cohort/modules/` |
| Checksums | `fhir/manifest.json` |
| Listing | `catalog.json` |
| Case analytics code | Case app |
| Cohort analytics engine, generator code | Cohort app |

A new disease that uses existing analytic types should be content only. A new kind of analytic needs an app change.

## Phases
0. **Baseline:** confirm both apps work with the slimmed repo.
1. **Live on/off:** no restart.
2. **One entry per disease:** shown once, with a separate switch in each app.
3. **Clear labels:** what analytics and synthetic data each switch gives.
4. **End-to-end proof:** on, generate, run, off, for every disease.
5. **Authoring:** a documented, checked way to add or change content.

## Out of scope unless decided later
Renaming the repo to "Analytics" (the GitHub Pages address does not redirect, so both apps would need the new address). New analytic types. Real patient data.

## Code mapping and FHIR to OMOP (added 2026-12-26, current priority)
`clinical data -> semantic validation -> intelligence`. Local codes are kept; standard concepts are added beside them after review. Then OMOP export, mapping quality and impact, and a claims procedure-diagnosis check.

This is app work in the Cohort app, so it widens the earlier scope ("new analytic types" above). Full plan and task detail: [SEMANTIC_MAPPING_PLAN.md](https://github.com/avi33tbtt/VibeRounds-Clinical-Analytics-App/blob/main/docs/SEMANTIC_MAPPING_PLAN.md).
