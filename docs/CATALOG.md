# The catalog: how the market is arranged

**Prototype. Synthetic data only. Not for clinical use.** Everything here is demo content until a named clinician owner reviews it (ED-2).

## The arrangement

```
1. CCIS
   Pathways         Case | Cohort
   Analytics        Case | Cohort
   Building blocks  (elements and element groups, shared)
2. FHIR
   Pathways         Case | Cohort
   Analytics        Case | Cohort
```

Open `CATALOG.md` to read it, or `catalog.json` to load it in an app. An empty slot is kept and says why it is empty, so a missing cohort entry is visible and not silently absent. `byTopic` in `catalog.json` lists entries by condition (`diabetes`, `hypertension`, `chronic-kidney-disease`, `snake-envenomation`, `general`), across both families.

## What the two families are

| | CCIS | FHIR |
|---|---|---|
| Source | Studio / CCIS `market-build`, merged by `scripts/merge-market.js` | the two FHIR apps, imported by `scripts/import-fhir.js` |
| Where the files are | `artefacts/<id>/<version>.json` (unchanged) | `fhir/` |
| Format | `ccis-market/1`, canonical bytes, signed index | the app's own JSON, copied byte for byte |
| Case pathways | CCIS pathways (entry forms) | case app templates (`fhir/case/pathways/`, with their profile in `fhir/case/profiles/`) |
| Case analytics | CCIS analytics packages | case app analytics (V1 to V5 modes) |
| Cohort analytics | none yet | cohort app disease modules (`fhir/cohort/modules/`) and the analytics each one builds |

FHIR entries have a `delivery`:

- `definition-file`: the entry has a JSON file in `fhir/` (a case template, or a cohort disease module).
- `listing`: the entry is a catalog listing only. The case app's analytics are code inside the app (`implementedIn` gives repo, commit and file). There is no standalone package to download until the Studio mapping is settled (case app `docs/IR13-STUDIO-MAPPING.md`, row J0).

Every FHIR file records the app repo, the exact commit and the path it came from, and its SHA-256.

## Rules

1. **Nothing in `artefacts/` moves or changes.** The catalog only points at it. Every CCIS version entry repeats the checksum from the signed `index.json`.
2. **`catalog.json` is not signed.** It is navigation, not proof. Verify a CCIS entry against `index.json` and its signature.
3. **Never hand-edit** `catalog.json`, `CATALOG.md`, `fhir/manifest.json` or anything under `fhir/`. They are generated.
4. **Nothing is filed by guess.** If the builder cannot tell the scope or topic of a new CCIS artefact it stops with `CAT-SCOPE` or `CAT-TOPIC` and says what to add to `scripts/catalog-config.json`.

### How case or cohort is decided for a CCIS artefact

| Artefact | Rule |
|---|---|
| analytics package | question starts "For this case" → case; "For this cohort" or "Across all cases/patients" → cohort |
| pathway with an entry form | case (the form is filled for one case) |
| pathway without one | the scope its analytics packages share |
| element, element group | shared |
| anything else | add it to `scopeOverrides` in `scripts/catalog-config.json` |

The reason is stored on each entry as `scopeBasis`.

## Tasks

**A CCIS artefact was added** (after `merge-market.js`):

```
node scripts/build-catalog.js
git add catalog.json CATALOG.md
```

**The FHIR apps changed** (maintainer, with clean checkouts and `npm ci` run in each):

```
node scripts/import-fhir.js --case-app <case-app-dir> --cohort-app <cohort-app-dir>
node scripts/build-catalog.js
```

The import refuses a checkout with uncommitted changes, because the recorded commit would not describe the files. It loads each app's own modules to read analytic ids and titles, so run it only on checkouts you trust. Only the DM2, HTN and CKD content (and the shared analytics their pathways call) is imported; other templates and analytics of the apps are left out on purpose. To add one, extend `CASE_TEMPLATES` or `COHORT_MODULES` in `scripts/import-fhir.js`.

**Check** (CI runs this on every push and pull request):

```
node scripts/build-catalog.js --check
```

| Code | Meaning |
|---|---|
| `CAT-STALE` | `catalog.json` or `CATALOG.md` is not what the market now produces. Run the builder. |
| `CAT-SCOPE`, `CAT-TOPIC`, `CAT-TYPE` | A new artefact has no place yet. Add the rule named in the message. |
| `CAT-CCIS-*` | The catalog and `index.json` disagree about a released artefact. |
| `CAT-FHIR-FILE-CHANGED` | A file under `fhir/` no longer matches its recorded SHA-256. Re-import it. |
| `CAT-FHIR-*` | A pathway step, file or reference does not resolve. |
| `CAT-LOAD` | A file that `index.json` or `fhir/manifest.json` names cannot be read. Run `check-market.js` first. |

## Known gaps

- There are no CCIS cohort analytics or pathways, and no FHIR cohort pathways. The slots are kept so that they show up when they exist.
- The cohort app's HTN module declares a `followup` analytic that the app does not build yet. It is recorded as `notBuilt` in `fhir/manifest.json` and is not listed in the catalog.
- Mode names are the apps' own. The case app has V1 to V5 handlers; the cohort app lists V2 to V5. They are not mapped to each other.
- FHIR content is not CCIS-validated and has no checksummed release or signature. Turning it into CCIS artefacts is the Studio mapping task (row J0).
