# Tracker

Plan: [PLAN.md](PLAN.md). Prototype, synthetic data only.

## Rules
- One task per session, in order.
- Done means its check passed. Then tick it and add one line to the Log.
- Commit messages start with the task id.
- If a task turns out bigger than one session, split it here first.

## Next: B1

| Done | ID | Repo | Task | Check |
|---|---|---|---|---|
| [ ] | B1 | Case | Run tests and the app against this repo; list failures | Test results recorded; a pathway installs, switches on and off |
| [ ] | B2 | Cohort | Same for Cohort | Test results recorded; a module installs, switches on and off |
| [ ] | B3 | Case, Cohort | Fix or retire `market-copy-sync --check` (its source files were removed here) | No test or command expects the removed files |
| [ ] | B4 | Cohort | Remove the parked note pointing to M19 in the deleted EMR repo; drop other dead links to deleted repos in all apps | Search for the deleted repo names; only history notes remain |
| [ ] | L1 | Cohort | Reload disease modules when one is installed, switched or removed | Analytics list changes with no restart; test added |
| [ ] | L2 | Cohort | Generator list follows the same reload | Off disease is refused by the generator at once |
| [ ] | L3 | Case | Check whether Case needs a restart; fix if it does | Same checks as L1 and L2 |
| [ ] | D1 | Marketplace | Group catalog entries by disease (Case part, Cohort part) | `catalog.json` updated; apps still load it |
| [ ] | D2 | Case | Show one entry per disease with its switch | Switch turns the disease's pathway and profile on and off together |
| [ ] | D3 | Cohort | Same for Cohort | Switch turns the module and rule pack on and off together |
| [ ] | U1 | Case, Cohort | Each entry lists its analytics and the synthetic data it generates | Text matches what actually appears |
| [ ] | E1 | Case | For each disease: on, generate, run analytics, off | No empty result without a stated reason |
| [ ] | E2 | Cohort | Same, including `dm2-htn` with `dm2` and `htn` | Same |
| [ ] | A1 | Marketplace | Write how to add a disease; script updates manifest sizes and checksums | A trial disease is added by following the document only |
| [ ] | A2 | Marketplace | Check content shape in CI (required fields, generator, catalog matches files) | CI fails on a deliberately broken file |

## Log
- 2026-12-22: Repo slimmed to Case and Cohort content; plan and tracker added. Old state: tag `pre-slim-2026-12-22`.
