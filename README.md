# Vibe Rounds Marketplace

**Prototype. Synthetic data only. Not for clinical use.** Nothing here has been clinically reviewed.

Shared content for the Case and Cohort analytics apps. To read it from another app, see [CONTRACT.md](CONTRACT.md).

- `fhir/case/`: pathways and profiles that the Case app installs. Case analytics are built into the app.
- `fhir/cohort/modules/`: disease modules and rule packs that the Cohort app installs.
- `fhir/forms/<package>/`: draft forms and alert rules from VCEI Studio. An admin can install, view and download them in both apps. The Case app's Clinical forms fills one from a case's records, read-only, and shows its alerts; neither app takes typed answers or stores them.
- `fhir/analytics/<scope>-<id>.json`: draft analytics from VCEI Studio. Each names app analytics to run. Check with `node scripts/check-analytics.js`.
- `emr/forms/<id>/<version>.json`: draft forms for the Contextual EMR, listed in `emr/manifest.json`. The Case and Cohort apps do not read them. Check with `node scripts/check-emr.js`.
- `fhir/manifest.json`: checksum and size of every file above. Check with `node scripts/check.js`.
- `fhir/capabilities/<id>.json`: capability manifests for the Research Intelligence Engine (role `capability`). Check with `node scripts/check-capabilities.js`.
- `catalog.json`: browsable listing of the Case and Cohort analytics. Its `diseases` list groups them by disease; rebuild it with `node scripts/catalog-diseases.js`.
- `index.json`: intentionally empty. The apps' loader requires it.

Content removed on 2026-12-22 (CCIS, VCF forms, encyclopedia, packs, build scripts) is kept under the tag `pre-slim-2026-12-22` (commit 51778b8).

Plan: [PLAN.md](https://github.com/avi33tbtt/temp/blob/main/records/marketplace/PLAN.md). Progress: [TRACKER.md](https://github.com/avi33tbtt/temp/blob/main/records/marketplace/TRACKER.md).

---

Plans, trackers and logs for this project are kept in [avi33tbtt/temp](https://github.com/avi33tbtt/temp/tree/main/records/marketplace).
