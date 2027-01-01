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
- `fhir/navigation.json`: one navigation order for all apps, built by `node scripts/navigation.js` from the content and `navigation-forms.json`.
- `index.json`: intentionally empty. The apps' loader requires it.
- To add a disease, follow [ADDING-A-DISEASE.md](ADDING-A-DISEASE.md).

Content removed on 2026-12-22 (CCIS, VCF forms, encyclopedia, packs, build scripts) is kept under the tag `pre-slim-2026-12-22` (commit 51778b8).

---

Plans, trackers and logs for this project are kept in a private planning repository.
