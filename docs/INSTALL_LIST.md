# Install list (S7.12, S5.17)
> **PROTOTYPE. Synthetic data only. Not for clinical use.**

`install-list.json` (root, generated in S7.12b to d) is the one file the Case app, the Cohort app and VCF read to see what they may install. They do not parse folders. A consumer still verifies the file's `checksum` before use; an altered file is refused.

Format `vibe-market-install-list/1`: `{ format, entries: [...] }`. No timestamps, so the file is the same on every build.

| Field | Meaning |
|---|---|
| `id`, `version` | the item's own id and version text |
| `kind` | `pathway`, `profile`, `analytic`, `disease-module`, `form`, `relation`, `module-link` |
| `status` | `draft`, `starter`, `demo`, `reviewed`, `published`, `deprecated` (shown to the admin; nothing here means clinically reviewed) |
| `checksum` | `sha256:` and 64 lowercase hex characters of the file at `path` |
| `path` | repo-relative path of the file (no `..`, no leading `/`) |
| `slicePath` | optional: the connectome slice published beside it |
| `fits` | which of `case`, `cohort`, `vcf` can install it |
| `dataNeeds` | what the item needs in the data (for example `problems`); may be empty |
| `title` | optional display text |

`kind`, `id` and `version` together are unique. Check the shape: `node scripts/install-list-schema.js install-list.json`. Whether each file exists and matches its checksum is not the schema's job: `node scripts/build-install-list.js --check` (run in CI) does that, and also checks each `slicePath`.

## Where entries come from
- `fhir/manifest.json`: Case pathways and profiles, Cohort disease modules (S7.12b).
- `index.json` (S7.12c): every `pathway` and `analytics-package` version under `artefacts/`, marked `fits: ["case"]`; `dataNeeds` are the element or `element.field` names inside the file. Contextual elements and element groups are not listed.
- **No app can run the `artefacts/` (CCIS format) entries yet.** `fits` says where they are meant to go (D-08), not that the app loads them. An app must offer only the formats it reads.
- No connectome slice is published beside any of these files, so no entry has `slicePath`.
- Not listed: encyclopedia analytics specs (not in `index.json`; no app reads them).
