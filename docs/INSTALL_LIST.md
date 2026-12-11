# Install list (S7.12, S5.17)
> **PROTOTYPE. Synthetic data only. Not for clinical use.**

`install-list.json` (root, generated in S7.12b to d) is the one file the Case app, the Cohort app and VCF read to see what they may install. They do not parse folders. A consumer still verifies the file's `checksum` before use; an altered file is refused.

Format `vibe-market-install-list/1`: `{ format, entries: [...] }`. No timestamps, so the file is the same on every build.

| Field | Meaning |
|---|---|
| `id`, `version` | the item's own id and version text |
| `kind` | `pathway`, `profile`, `analytic`, `disease-module`, `form`, `relation`, `module-link`, `analytics-spec` |
| `status` | `draft`, `starter`, `demo`, `reviewed`, `published`, `deprecated` (shown to the admin; nothing here means clinically reviewed) |
| `checksum` | `sha256:` and 64 lowercase hex characters of the file at `path` |
| `path` | repo-relative path of the file (no `..`, no leading `/`) |
| `slicePath` | optional: the connectome slice published beside it |
| `sliceChecksum` | `sha256:` of that slice file; a slice without a matching one is refused by `--check` |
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

## Entries for VCF (S5.17a)
Same file, same entry shape. VCF lists the entries whose `fits` contains `vcf`.

| `kind` | What VCF installs | `dataNeeds` |
|---|---|---|
| `form` | a released form (none until S7.07b) | what the form reads from the patient's data |
| `relation` | a relation set (contextual element suggestions) | what its conditions read; may be empty |
| `pathway` | a pathway to recommend | what the pathway needs |
| `module-link` | a link from a concept to a Case or Cohort analytics module | what its condition reads |

Rules checked by the schema: `form`, `relation` and `module-link` must fit `vcf`; `vcf` may not be named on any other kind than these and `pathway`. Installing is not activating: nothing is recommended until an admin activates it (S5.11).

### Relations (S5.17b)
Every `relation-set` of `encyclopedia/index.json` is listed once, `kind: relation`, `fits: ["vcf"]`, checksum equal to the index's (a difference fails the build). `dataNeeds` are what the set's `when` conditions read: `<system>|<code>` for a recency check, `form:<formId>` for a completed-form check; a set with no `when` has none.
Module links: no file of that kind exists yet (no connectome slice is published beside any module), so none is listed and none is invented. They are added when such files exist.

### Pathways and forms (S5.17c)
Nothing is listed for VCF yet, on purpose:
- **Forms:** a form is listed only when it is a released VCF form under `fhir/vcf/` (S7.07b, blocked on S5.02 and S5.03). That folder does not exist, so there is no `form` entry. The encyclopedia's own form (`core.vitals-form`) is not a released VCF form and is not listed.
- **Pathways:** the 8 listed pathways are in Case and CCIS formats and fit `case` only. VCF reads neither, and no relation yet says when to recommend one (S5.12). The fever pathway is S7.11. None is marked `vcf`.

When those exist, the builder gets a source for each and the entries appear; until then a test fails if a `form` entry or a `vcf` pathway shows up without a released file behind it.


## CI check (S5.17d)
`scripts/check-market.js` also checks the list (`checkInstallList`), so one command covers the market and the list. It reports, by rule id and path only (never file text): `C2-LIST-MISSING`, `C2-LIST-INVALID`, `C2-LIST-STALE`, `C2-LIST-SLICE-CHECKSUM`, `C2-LIST-SOURCE` (a source file missing or not matching the manifest or index), `C2-LIST-FILE-MISSING`, `C2-LIST-CHECKSUM`, `C2-LIST-SLICE-MISSING`. Each has plain-words text and a row in `docs/PUBLISHING.md`. `build-install-list.js --check` stays as its own CI step. A consumer such as VCF lists from `install-list.json` alone and still verifies each entry's checksum before install.

## Analytics specs (S7.09b1)
Every `analytics-spec` of `encyclopedia/index.json` is listed once, `kind: analytics-spec`, `fits` = the spec's own `apps` (`case`, `cohort`; never `vcf`), checksum equal to the index's (a difference fails the build). `dataNeeds` are `element:<id>` for each input element, sorted. A spec says what is measured, not how: the app reads it with `scripts/analytics-spec-reader.js` and computes itself. Listing a spec does not make an app compute it; that is S7.09b2 to b4 (Case) and S7.09c (Cohort).
