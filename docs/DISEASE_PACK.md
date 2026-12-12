# Disease pack (S12.04)

> **PROTOTYPE. Synthetic data only. Not for clinical use.** Written 2026-12-11. Design for the owner to read; nothing here is built yet and nothing is marked reviewed. The checker is S12.05, the first pack is S12.06.

## 1. Why a pack

Today one disease is spread over six places: relations (`encyclopedia/relation-set/`), forms (`encyclopedia/form/`), a pathway (`fhir/case/pathways/`, `artefacts/`), a Case profile, a Cohort module (`fhir/cohort/modules/`), and test patients that live in VCF `fixtures/demo/`. Adding a disease means touching all of them by hand, and nothing says whether the set is complete. A **pack** is one folder and one manifest that names every part of one disease, so one command can check it and one admin action can install it. Snake bite (S12.13) is the proof that a new disease needs no one-off code.

A pack **adds no new kind of clinical content**. It only says which existing, versioned, checksummed files belong together.

## 2. Folder

```
packs/<pack-id>/
  pack.json            the manifest (section 3)
  cases/
    rules.json         what the synthetic patients must show (section 5)
    generated/         written by the generator (S12.07), one Bundle per patient
    README.md          synthetic only; how to regenerate
```

Pack ids follow the repo id rule (`^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$`, no terminology code in the id). Suggested: `dm2`, `htn`, `fever`, `snake-bite`. The family must be in `scripts/catalog-config.json` as for any other id.

**Where the parts live.** The pack folder holds the manifest and the synthetic cases only. Relations, forms, pathways and modules stay where they are today and are **referenced by id, exact version and sha256**. Reason: a released file never changes and `check-market.js`, the install list and the apps already read those places; copying them into the pack would make two copies of the same bytes. (Open point A.)

## 3. Manifest `pack.json`, format `vibe-disease-pack/1`

| Field | Meaning |
|---|---|
| `format`, `id`, `version` | `vibe-disease-pack/1`; pack id; `MAJOR.MINOR.PATCH`. A change to any referenced part is a new pack version |
| `name`, `summary` | plain text, shown as plain text |
| `status` | `draft`, `reviewed`, `published`, `deprecated`. **Derived rule below** |
| `dependsOn` | list of `{ pack, version }` for packs this one needs (for example `fever` needs `core`); exact versions, no ranges, no cycles |
| `governance` | `provenance`, `license`; `reviewer` and `reviewedOn` only when `status` is `reviewed` or higher |
| `parts` | the seven lists below |
| `synthetic` | `{ rules: "cases/rules.json" }` |

`parts` (every entry is `{ id, version, checksum }`, the checksum being the one in `index.json`, `encyclopedia/index.json` or `fhir/manifest.json`):

| List | Holds | Today's example (DM2) |
|---|---|---|
| `relations` | relation sets (the `signals` relations that make VCF suggest) | `dm.hba1c-relations`, `dm.pathway-relations` |
| `forms` | forms VCF offers; a draft form from the encyclopedia (version `MAJOR.MINOR.PATCH`) or a released VCF form from `fhir/vcf/` (whole-number version, for example `blood-pressure` `1`; S12.06c). Both ways stay open: draft forms for authoring and testing, released forms for release | the HbA1c form (not published yet: S7.07) |
| `pathways` | the pathway shown in the EMR | `dm2-comprehensive` |
| `caseProfiles` | Case data profiles (S13): the profile file; it may carry the `generator` block | `ckd` |
| `caseModules` | Case analytics (analytics specs) | `dm.hba1c-recency` |
| `cohortModules` | Cohort disease modules | `dm2` |
| `elements` | the elements the relations and modules use | `dm.type-2-diabetes`, `dm.hba1c`, ... |

**Generator rule (S13, owner rule 1).** Every disease comes with its own synthetic data generator. The generator is a `generator` block inside a Cohort module or a Case profile, so `cohortModules` or `caseProfiles` must list at least one part (S13.06.1, `scripts/pack-schema.js`); the checker opens that part and names it when the block is missing (S13.06.2).

A list may be empty only if the pack says why in `governance.provenance` (for example, a first fever pack with no Cohort module).

**Review state is derived, never typed in by a tool.** A pack is `draft` unless every referenced part is `reviewed` or higher **and** a named human reviewer is recorded. The generator, checker and installer never set `reviewed`. Any draft part makes the pack draft. A draft pack speaks in VCF only while the S12.03 demo switch is ON, labelled DEMO; a reviewed pack works in both states.

## 4. What the checker will prove (S12.05)

One command, `node scripts/check-pack.js <pack-dir>` (also `--all [packs-dir]`), prints every fault with its path, never stopping at the first. **Built (S13.06.2, first part of S12.05):** checks 1, 2, 6, 7, the synthetic rules file existing, the generator rule below, and (S13.06.3a) the relation half of check 4 and check 5. The forms half of check 4 is built too (S13.06.3b1: each form passes `form-schema.js`, each field fits the element it names, and that element, at its exact version, is a part of the pack or of a `dependsOn` pack). Check 3 is built too (S13.06.3b2): every anchor code and crosswalk of the pack's elements must be in a system the repo holds a terminology reference for, an anchor code only in a system whose role is `anchor`, and demo placeholder codes (a `demo` version, or a reference with no release) are listed as `unverified` in the result and on the command line, not as faults. Checks 8 and 9 are built too (S13.06.3c, see below). A part is looked up in `install-list.json` (kinds relation, pathway, profile, disease-module, analytics-spec, analytic) or `encyclopedia/index.json` (forms, elements) by kind, id and exact version; a file that carries no version (Case profiles, `fhir/` pathways) is listed as `unversioned`, and its checksum pins the bytes. **Generator rule:** every Cohort module and Case profile of the pack is opened and must hold a `generator` block, or the checker names it (so DM2 and HTN need their blocks before their packs pass). Planned checks:

1. Manifest shape: closed fields, id and version patterns, no unknown key.
2. Every part exists, its checksum matches, its version is exact.
3. Every element code is in a system the repo's terminology references hold (draft codes are allowed but reported as `unverified`). A check against a real release's code list waits for S10 (licensed files).
4. Forms pass `scripts/form-schema.js`; relation sets pass `check-relations.js` and every relation end resolves to a part of this pack or of a pack in `dependsOn`.
5. Every `signals` relation ends in something to act on: a pathway, a Case analytic (`analytics-spec`), a Cohort module, or an element that a `measuredBy` relation (this pack or a `dependsOn` pack) ties to a form. (Built S13.06.3a. The analytic and module ends were added when S5.12c and S5.12d made them legal signal ends.) A relation end of kind `rule` or `fhir-path` is held outside the repo and is not checked; an end of kind element, group, pathway, analytics-spec, module or form must be a part of the pack or of a `dependsOn` pack.
6. `dependsOn` exists and has no cycle.
7. Review rule: status `reviewed` needs a reviewer and all-reviewed parts.
8. Synthetic cases (section 5): `cases/rules.json` is valid and names this pack; `cases/generated/` is exactly what `pack-cases.js --check` expects (nothing missing, extra, changed or mis-listed); all four outcomes are there with their expected result; every case passes the EMR import checker. **The EMR checker is in the EMR repo**: it runs only when an EMR clone is given (`EMR_DIR`, the way the CCIS tests use `CCIS_DIR`). Without it the result lists it as `skipped` (the command line prints `not run`), which is not a fault and not a proof. (Built S13.06.3c.)
9. No patient data, nothing marked real: every case file name starts `synthetic-<pack>-`, every Bundle id and resource id carries `synthetic-` (the generator's `fx-`, `pt-`, `cond-`, `obs-` prefixes are allowed), and every Bundle has the `synthetic` tag. (Built S13.06.3c.)

## 5. Synthetic cases (generator is S12.07)

`cases/rules.json` states, per outcome, what the generated patient must carry. The standard set is the four outcomes already used for the VCF demo:

| Case | Expected result in VCF |
|---|---|
| signals, no data | the trigger is present, the needed result is missing: the form is suggested |
| signals, old data | the result exists but is older than the rule's window: suggested |
| signals, recent data | the result is within the window: not suggested |
| no rule | a patient the pack does not concern: nothing suggested |

Dates are written **relative to today** (for example "91 days ago") and resolved when the generator runs, so regenerating next month gives the same four outcomes. Output is a FHIR `collection` Bundle with one Patient, in the form the EMR Import tab accepts. Generated files are committed so the checker needs no clock; the checker re-derives them with a fixed date to prove the rules still produce them. Never real data; Synthea-style outside files are a different thing (S12.16 to S12.19).

**Generator (S12.07, built).** `node scripts/pack-cases.js <rules.json> [--out <dir>] [--today YYYY-MM-DD]` writes the four Bundles plus `index.json` (the date used, the sha256 of the rules and of each file, the expected result). `--check` regenerates with the recorded date and names every file that differs, is missing, is extra, or whose rules changed. The rules format is `vibe-pack-case-rules/1`: `trigger` (a Condition coding and `onsetDaysAgo`), `result` (category, coding, value, unit, `windowDays`, optional `recentDaysAgo` and `oldDaysAgo`; default recent = a third of the window, old = window + 30 days) and `noRule` (a Condition the pack does not concern). Example: `test/fixtures/pack-cases/rules.dm2.json`. The first real `rules.json` is the CKD pack's (`packs/ckd/cases/rules.json`, S13.06.4); the DM2 pack's comes with S12.06.

**First pack (S13.06.4).** `packs/ckd/` (draft): the CKD pathway, Case profile, two kidney-function analytics, Cohort module and five elements, by id, exact version and checksum; no relation set or form yet (open point G). CI runs `node scripts/check-pack.js --all` with `EMR_DIR` set to a pinned EMR checkout (`EMR_SHA` in `ci.yml`), so every case is proven importable.

## 6. Install and activate (S12.08, S12.15)

- The install list (`install-list.json`) has a `kind: "pack"` entry per pack with `fits: ["vcf"]` (only VCF), the manifest's own `status` (never set by the builder) and the checksum of `packs/<id>/pack.json`; `dataNeeds` is empty. **Built (S12.08a):** `install-list-schema.js` and `build-install-list.js`; a manifest that fails `pack-schema.js`, is not JSON, or sits in a folder that is not its id is a problem, not an entry.
- Installing a pack installs each part through the route VCF already has for that kind; **installing is not activating** (S5.11): an admin activates the pack, or deactivates it, in one step.
- Case and Cohort install their own parts (pathway, modules) from the same list; they do not read the pack.
- The admin page shows the pack's review state beside its name. Explore and install (S12.15) is a screen over the same list, built last.

## 7. What the relation format must say first

A DM2 or HTN pack needs two things the format cannot say today. Both were decided on 2026-12-11 (recommended decision taken) and are built in S5.12c and S5.12d, which **S12.06 and S12.11 need**:

- `signals` from an element to a Case analytic (`analytics-spec`), S5.12c;
- `signals` from an element to a Cohort disease module (kind `module`; the end is a `disease-module` entry of `install-list.json`), S5.12d1;
- `signals` from an element to a Cohort disease module (new end kind `module`), S5.12d.

A fever pack also needs the fever pathway as a `pathway` end (S7.11); the encyclopedia trajectory `core.fever-trajectory` is not accepted as an end yet.

## 8. Not in a pack

Terminology files (S10, licensed, never committed), patient data, review decisions, VCF or EMR settings, and CQL (optional export only).

## 9. Open points for the owner

Each has a recommended answer; say "take the recommended decisions" or change any.

| | Question | Recommended |
|---|---|---|
| A | Pack folder holds the manifest and cases only, and refers to parts by id, version and checksum (section 2). Or copy the parts into the pack folder? | Refer; no second copy |
| B | Pack id naming: `dm2`, `htn`, `fever`, `snake-bite` | Yes |
| C | Review state derived from the parts and a named reviewer, never set by a tool (section 3) | Yes |
| D | `dependsOn` between packs allowed (fever on a `core` pack), exact versions only | Yes, but none in the first DM2 pack |
| E | Generated synthetic cases are committed and checked by regenerating with a fixed date (section 5) | Yes |
| F | New install-list kind `pack` (section 6) | Yes, in S12.08 |
| G | A pack may have an empty list if its provenance says why (for example no Cohort module for fever) | Yes |
| H | Who is the named reviewer for a first reviewed pack (needed only when you want one past `draft`) | Yours to name; none assumed |

After your answers, S12.05 (checker) follows this document, and the stage file's S12.05 to S12.13 rows are updated to match any change.
