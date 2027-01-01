# Reading the Marketplace (for any app)

**Prototype. Synthetic data only. Not for clinical use.** Nothing here is clinically reviewed. A checksum proves the same bytes, not who published them or that they are safe.

## 1. Fetch
Base: `https://avi33tbtt.github.io/Vibe-Rounds---Marketplace/`, or `https://raw.githubusercontent.com/avi33tbtt/Vibe-Rounds---Marketplace/main/`. Or a clone.
Read `fhir/manifest.json` (format `vibe-market-fhir/1`): `files: [{ path, role, sha256, bytes }]`.

## 2. Verify
Fetch each file you use and compare its length and SHA-256 with the manifest. On any difference, use nothing from that read. Refuse paths that are absolute or contain `..`. Ignore roles you do not know.

`catalog.json` is for browsing only and is not checksummed. Take content from the verified files.

## 3. List
| Role | Path | What it is |
|---|---|---|
| `template`, `profile` | `fhir/case/...` | Case pathway and profile |
| `disease-module`, `disease-rules` | `fhir/cohort/modules/...` | Cohort module and rule pack |
| `analytic` | `fhir/analytics/<scope>-<id>.json` | One analytic to run (way A) |
| `form-package`, `form`, `form-rules` | `fhir/forms/<id>/` | Form, its alert rules and links (way B) |
| `care-pathway` | `fhir/pathways/<id>.json` | Care pathway (`vie-pathway/1`) for V-VIE: care elements, evidence, needs. Not the same as a Case `template`. The Case and Cohort apps ignore it |
| `reference-design` | `fhir/designs/<id>.json` | A local design of a care pathway (`vie-design/1`) shared through V-VIE. Unreviewed unless it says otherwise. The Case and Cohort apps ignore it |
| `navigation` | `fhir/navigation.json` | The order to show content in (`vibe-market-navigation/1`), see below |
| `capability` | `fhir/capabilities/<id>.json` | Manifest of a research-engine capability. The Case and Cohort apps ignore it. Listing it grants nothing |
| `reference-set`, `reference-units`, `reference-ranges`, `reference-targets` | `fhir/reference/<set>/` | Reference set (`vibe-reference-set/1`) and its three packs (`vibe-reference-pack/1`). No app reads them yet |

### Navigation
`fhir/navigation.json` lets every app show the same tree. Show it in the order given; do not sort or regroup it, and do not guess placement from titles.
- `diseases[]` (A to Z): `{ id, title, install: { case, cohort }, carePathway, stages, independent: { case, cohort } }`.
- `stages[]` (journey order, empty ones left out): `{ id, title, forms }`. A form is `{ id, title, package, emr: [{ path, version }], connected: { case, cohort } }`.
- An analytic is `{ id, scope, title, path? }`. With `path` it is a published file (way A); without, it is built into the app and comes with the disease's `install` files.
- `connected` follows the form's `links`, `emr/links.json` and an analytic's `form`. `independent` is the rest of the disease's analytics.
- `general` holds what belongs to no disease.

Each app shows only what it can use. The file only arranges content: still verify each file before use. Paths under `emr/` are verified with `emr/manifest.json`.

## 4. Run
Nothing installs or runs by itself: a user chooses. Show drafts as drafts.

**Way A, one analytic** (`vcei-analytic/1`): `{ id, scope, title, intent, disease, status, coverage, runsAs, requires?, missing?, form? }`
- `scope: case`: run the analytics named in `runsAs` for one patient. If `requires` is set, that disease's profile and pathway must be installed and on.
- `scope: cohort`: install the module `requires` (and its rule pack), then run the `runsAs` analytics of that module on the cohort.
- `coverage: partial`: show `missing` next to the result.
- If you lack any analytic in `runsAs`, or the required content, say so and do not run.

**Review.** A form package or analytic with `status: reviewed` carries `review: { by, date }` (`date` as YYYY-MM-DD). The name is typed by the publisher and not verified: show it as a claim. A review holds for that version or file content only; an edit goes back to `draft`.

**Way B, from a form**: read `fhir/forms/<id>/manifest.json` (`vcei-package/1`). Verify its `files` against its own checksums too.
- `links.case = { pathway, profile }`: install both, then run the pathway.
- `links.cohort = { module }`: install the module and rules, then run its analytics.
- Analytic records with `form: <id>` also belong to this form.
- No `links`: the form has no pathway or module of its own.

## Not covered
Forms under `emr/` have their own list, `emr/manifest.json`. Their analytics links are in `emr/links.json` (`vcei-emr-links/1`, present only once something is linked):
`forms: [{ id, version, analytics: [path] }]`. A link holds for that form version only. Take each analytic from the verified files in `fhir/manifest.json` and run it as in way A. `links.json` itself is not checksummed. A link does not move data: results need records with the LOINC codes and units the analytic expects.

Reviews of these forms are in `emr/reviews.json` (`vcei-emr-reviews/1`, present only once something is reviewed): `reviews: [{ id, version, by, date }]`. A review holds for that form version only, and the form file itself does not change. The same claim warning applies. `reviews.json` is not checksummed.

## Reference sets
`set.json`: `{ format, id, version, owner, title, status, basedOn, packs: { units, ranges, targets: { file, sha256, bytes } } }`. Each pack: `{ format, set, version, kind, rows }`. `scripts/check-reference.js` is the schema.
- units: a value in `to` = value in `from` x `factor` + `offset`.
- ranges: `ageMin` is included, `ageMax` is excluded; `low` or `high` may be null. The most specific row wins (sex and age, then sex, then age, then general).
- targets: the goal is met when the value is below `below`.
- A set with `status: unreviewed` must be shown as unreviewed. The `vibe-rounds` rows are demo values with no guideline source.
