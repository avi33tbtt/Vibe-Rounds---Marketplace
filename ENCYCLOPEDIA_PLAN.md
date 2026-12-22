# VibeRounds Clinical Intelligence Encyclopedia: Plan and Tracker

> **PARKED (owner 2026-12-22): do not pick tasks from this file.** All work is tracked in the EMR repo: [M19](https://github.com/avi33tbtt/Vibe-Rounds---EMR/blob/main/program/plan/M19.md). Kept as history.

The encyclopedia is the **Marketplace repo, expanded** (`avi33tbtt/Vibe-Rounds---Marketplace`). It is not a separate application. This file defines the process, the model and the build chunks. Work one chunk per chat and tick it off in section 11.

---

## 0. How to use this file

- Each chunk in section 9 is a self-contained task with a deliverable and a "done when" check.
- Start a chat with "do next chunk" and paste this file plus the progress log.
- After each chunk, update the checkbox and add a line to the progress log (section 11).
- Do not start a phase before the previous phase's "done when" checks pass, except where a chunk says it is independent.

---

## 1. Purpose and principles

**Purpose.** A machine-readable clinical knowledge base in which one **contextual element** is the hub. Forms, pathways, rules, analytics and codes all attach to elements. The same knowledge serves the internal VibeRounds ecosystem and external FHIR-based EMRs.

**Principles.**

1. **The element is the hub.** Everything internal or external is a binding to an element.
2. **One source, two projections.** Author once; generate the native package (internal) and the FHIR package (external). Never hand-maintain both.
3. **FHIR + SNOMED CT is the main frame.** LOINC for labs and observations. ICD and local codes are crosswalks to that frame.
4. **Suggestions, not decisions.** The system suggests; the clinician or author decides. A suggestion is never a diagnosis.
5. **Reviewed knowledge is never rewritten automatically.** Usage data may propose changes; a human reviewer approves them.
6. **Respect terminology licensing.** Reference codes and versions; do not redistribute restricted content.

---

## 2. Decisions

| # | Decision | Status |
|---|---|---|
| D1 | Encyclopedia = expanded Marketplace | Decided |
| D2 | Internal gets the full architecture; external gets no FHIR SDC forms (the EMR builds its own and maps fields to elements). **Reconciled for the new FHIR EMR (EMR-2):** that EMR is part of our own stack and uses VCF SDC forms; D2 still holds for any other external EMR | Decided; reconciliation **Confirmed** by the owner, 2026-12-08 (EMR programme D-05) |
| D3 | Element hub with bindings and crosswalks (FHIR + SNOMED CT; LOINC for labs; ICD and local via crosswalk). **Stands for the new FHIR EMR (EMR-3):** ICD and local codes are crosswalk entries only, never an element id or a primary binding; the EMR does not enter or store ICD | Decided; **Confirmed** by the owner, 2026-12-08 (EMR programme D-07, rule E-06) |
| D4 | Suggestion service for authors (Channel A) and EMR/analytics users (Channel B) | Decided |
| D5 | Element ID: **own stable ID** in the pattern of `docs/CONVENTIONS.md` section 2; SNOMED CT is a binding, never the ID. One element is one concept. | **Confirmed** by the owner, 2026-12-08 |
| D6 | v1 relations are **authored only**; the interaction log is built so derived relations can be added later | **Confirmed** by the owner, 2026-12-08 |
| D7 | Canonical schema is native; FHIR is a generated projection (definitions and bindings, no FHIR resources). New elements are their own type under `encyclopedia/`, not an extension of `contextual-element`. | **Confirmed** by the owner, 2026-12-08 (reply "Confirm D5, D6, D7" to `docs/DECISIONS_D5_D7.md`, which recommended this wording) |

Rationale for D5: SNOMED concepts can be retired, and composite elements (for example "fever episode") have no single code.

---

## 3. Architecture

```
                  Authors (Studio)
                        |
            Contextual Element Encyclopedia  (Marketplace)
   elements | bindings | crosswalks | relations | artifacts
        |                  |                      |
 Internal native package   |            FHIR package (external)
        |                  |                      |
 Studio / CCIS /     Suggestion service     EMR connector
 EMR Enhancer              |               (CDS Hooks / FHIR API)
        \                  |                      /
         Case analytics + Cohort analytics (both read elements)
                        |
              Interaction log -> feedback to authors
```

| | Internal ecosystem | External EMR / FHIR |
|---|---|---|
| Elements | Yes | Yes |
| Forms | Yes (built from elements) | No. The EMR maps its own fields to elements |
| Pathways / trajectories | Yes | Yes, as suggestions and definitions |
| CQL rules | Yes | Yes, executed as suggestions |
| Analytics definitions | Yes | Yes |
| Data shape | Form field + local code, or form field + SNOMED/LOINC | FHIR resource + terminology codes |

---

## 4. Contextual element schema (target)

| Group | Fields |
|---|---|
| Identity | `id` (stable, VibeRounds), `name`, `definition`, `kind` (observation, condition, procedure, medication, derived, composite), `status` |
| Value | `valueType`, `unit`, `plausibleRange`, `allowedValues` |
| Canonical anchor | `fhirResource`, `fhirPath`, `snomedCt`, `loinc` (labs/observations), terminology versions |
| Dependencies | measurement time, method, body site, other required elements |
| Internal binding | `formField`, `localCode` or `snomedCt`/`loinc` |
| External binding | FHIR profile/element, terminology used by the EMR (many allowed) |
| Crosswalks | `{ system, code, mapType, sourceVersion, reviewStatus }` for ICD and local codes |
| Governance | `version`, `reviewStatus`, `reviewer`, `provenance`, `license` notes |

`mapType`: equivalent, broader, narrower, related. ICD mainly maps to condition elements, not to observations such as BMI or HbA1c.

---

## 5. Relationship layer

Typed relations between elements, groups, pathways, forms, rules and analytics specs.

| Relation | Example |
|---|---|
| `requires` | fever requires temperature |
| `signals` | BMI signals metabolic syndrome pathway (a prompt to assess, not a diagnosis) |
| `memberOf` | HbA1c is part of the diabetes monitoring group |
| `measuredBy` | element measured by a form field or FHIR path |
| `involves` | diabetes pathway involves CKD and hypertension pathways |
| `coOccursWith` | derived, **not in v1** (D6) |

Each relation carries: type, rationale, source (`authored` or `derived`), reviewStatus, version.

---

## 6. Artifact types and dependencies

Existing in the Marketplace: elements, element groups, pathways, composed pathways, analytics packages.

To add: terminology references, forms (internal), CQL libraries, decision-support packages, trajectory definitions, relation sets, analytics specs.

Dependency direction: pathway -> forms and CQL -> elements -> terminology references. Every artifact lists its dependencies, compatible versions and review status.

---

## 7. Lifecycle (every artifact)

1. **Author** in Studio against the canonical schema.
2. **Validate**: schema, terminology codes resolve, dependencies exist, CQL compiles (only if someone adopts the optional CQL export; not required for the apps), projections are valid, unmapped codes flagged.
3. **Review** clinically: draft -> reviewed -> published -> deprecated, with a named reviewer.
4. **Version and publish** to the Marketplace (stable ID, semantic version, dependencies, license notes).
5. **Project** to the native package and the FHIR package.
6. **Consume**: internal apps, the external connector, and both analytics apps.
7. **Feed back**: interaction log and mapping coverage return to authors as proposed revisions.

---

## 8. Suggestion service

**Channel A, authors (in Studio)**

- Completeness: missing dependencies, thin pathways.
- Reuse: an existing element covers this concept.
- Mapping: proposed SNOMED/LOINC/ICD codes; crosswalk gaps.
- Related knowledge: elements and pathways that usually go together.
- Consistency: conflicts with existing rules or versions.
- Usage feedback: rarely captured elements, form questions with missing data.

**Channel B, EMR and analytics users**

- EMR users: missing elements, relevant forms or pathways, what to explore next, always as optional suggestions.
- Analytics users: related elements to chart, related pathways, comparable cohorts, care-gap prompts.
- Feedback: accept, dismiss, not relevant, with an optional reason.

**Loop.** Suggestion shown -> response logged against the relation or rule that produced it -> statistics updated -> surfaced to authors as proposed revisions -> reviewed -> new version.

Suggestion labels distinguish: *suggestion*, *indication for assessment*, *confirmed finding*. BMI alone never confirms a diagnosis or pathway eligibility.

---

## 9. Phases and chunks

### Phase 0: Foundation
- **0.1 Audit the Marketplace repo.** Document current artifact types, schemas, folder layout and how Studio, EMR Enhancer and CCIS consume it. *Done when:* a short audit note lists what exists and what is demo-only.
- **0.2 Conventions.** Folder layout for new artifact types, ID format, semantic versioning rules, naming. *Done when:* conventions file committed.
- **0.3 Close decisions D5-D7.** Record the final choices in section 2.

### Phase 1: Element schema and bindings
- **1.1 Element JSON Schema** (section 4) with validation.
- **1.2 Binding model:** internal and external bindings, many per element.
- **1.3 Crosswalk model** with map type, source version, review status.
- **1.4 Migrate the 11 existing elements** to the new schema.
- **1.5 Element validator** (CLI plus CI check). *Done when:* all migrated elements validate and errors are readable.

### Phase 2: Terminology and mapping
- **2.1 Terminology reference records** (system, version, license note; no redistributed content).
- **2.2 Crosswalk records** for the vertical-slice elements (ICD, local codes).
- **2.3 Inbound resolver:** code from any system -> element.
- **2.4 Outbound resolver:** element -> codes and FHIR representation for a consumer.
- **2.5 Mapping coverage report** (mapped vs unmapped, by element and system).

### Phase 3: Relationship layer
- **3.1 Relation schema** (section 5).
- **3.2 Author initial relations** for the slice (diabetes, hypertension, metabolic risk).
- **3.3 Relation validator:** dangling references, invalid types, cycles where disallowed.
- **3.4 Graph queries:** bottom-up (from an element), top-down (from a disease), context-driven (from a patient's available elements).

### Phase 4: Artifact types and packaging
- **4.1 Internal forms** built from elements.
- **4.2 Trajectories and pathways** linked to elements and forms.
- **4.3 CQL libraries and decision-support packages** (triggers, eligibility, missing-data checks). *Owner decision 2026-12-10: the CQL part is an optional export so others can extend it; no VibeRounds app runs CQL, and the decision-support packages and analytics specs are what the apps use.*
- **4.4 Analytics specs** for case and cohort apps, expressed on elements.
- **4.5 Dependency and compatibility metadata.**
- **4.6 Review status, provenance and license fields** across all artifact types.

### Phase 5: Projections
- **5.1 Native package** (everything, for internal apps).
- **5.2 FHIR package** (ObservationDefinition/StructureDefinition, ValueSet, CodeSystem references, PlanDefinition, Library/CQL, Measure; **no Questionnaire**).
- **5.3 Projection validation** against FHIR validators. *Done when:* generated output validates with no manual edits.

### Phase 6: Suggestion engine
- **6.1 Author suggestions** (Channel A rules from section 8).
- **6.2 Context suggestions** from a patient's available elements (Channel B, EMR).
- **6.3 Analytics exploration suggestions** (related elements, pathways, cohorts).
- **6.4 Interaction log** (what was suggested, from which relation or rule, and the response).
- **6.5 Feedback reports to authors** (proposals only, never auto-applied).

### Phase 7: Consumers
- **7.1 Studio** shows Channel A suggestions during authoring.
- **7.2 EMR Enhancer and CCIS** consume the native package and Channel B.
- **7.3 Case and cohort analytics apps** read element definitions and analytics specs.
- **7.4 External connector** (CDS Hooks / FHIR API) plus a **field-mapping tool** for an EMR to map its own fields to elements.

### Phase 8: Vertical slice and hardening
- **8.1 Slice content:** 20-30 diabetes and hypertension elements (BMI, blood pressure, HbA1c, fasting glucose, creatinine, eGFR, albuminuria, and so on) with bindings, crosswalks and relations.
- **8.2 End-to-end test:** author -> validate -> publish -> project -> internal use and external suggestion -> analytics -> feedback.
- **8.3 Clinical review pass** on slice content; update review status.
- **8.4 Demo and gap list.**

---

## 10. Risks and out of scope

- **Content is demo-only and not clinically reviewed.** Nothing is clinical advice until Phase 8.3 is done.
- **Terminology licensing** (SNOMED CT, LOINC, ICD maps) needs a check before any public distribution.
- **ICD mapping fits conditions better than observations**; expect uneven coverage.
- **Out of scope for v1:** derived (data-driven) relations, automatic knowledge updates, external FHIR SDC forms, full terminology server hosting.

---

## 11. Progress log

| Chunk | Status | Notes |
|---|---|---|
| 0.1 | [x] | Audit note: `docs/ENCYCLOPEDIA_AUDIT.md` (2026-12-08, at `7c98b05`) |
| 0.2 | [x] | `docs/CONVENTIONS.md` (2026-12-08): layout, ids, versions, naming; "In force" rules tested in `test/conventions.test.js`; "Proposed" rules wait for 0.3 |
| 0.3 | [x] | D5, D6, D7 confirmed by the owner 2026-12-08 and recorded in section 2 (sheet: `docs/DECISIONS_D5_D7.md`) |
| EMR-2, EMR-3 | [x] | D2 reconciled and D3 confirmed for the new FHIR EMR, recorded in section 2 (owner confirmation 2026-12-08, EMR programme D-05 and D-07) |
| 1.1 | [x] | `scripts/element-schema.js` (validator in code, no separate JSON Schema file), type `encyclopedia-element`, example `docs/examples/synthetic-body-temperature.json`, `test/element-schema.test.js` |
| 1.2-1.3 | [x] | `bindings` and `crosswalks` in `scripts/element-schema.js` and its test |
| 1.4 | [x] | 11 ecosystem field sets as draft composite elements under `encyclopedia/encyclopedia-element/<id>/0.1.0.json` (S7.02c); `test/encyclopedia-elements.test.js`; `artefacts/` unchanged |
| 1.5 | [x] | `scripts/build-encyclopedia-index.js` (write and `--check`), `encyclopedia/index.json` (`vibe-encyclopedia/1`, sha256 per file), CI step, `test/encyclopedia-index.test.js` |
| 2.1 | [x] | `terminology-reference` records (S7.03a) |
| 2.2 | [x] | Draft ICD-10 crosswalks on `dm.type-2-diabetes` (E11), `htn.hypertension` (I10 to I13, I15), `core.fever` (R50.9); `test/crosswalks.test.js` (S7.03b). No local codes exist for these elements, none invented |
| 2.3 | [x] | `scripts/resolve-inbound.js`: code from SNOMED CT, LOINC, RxNorm or ICD-10 to an element (anchor, then crosswalk, ambiguous listed, unmapped with reason, draft labelled, `reviewedOnly`); `test/resolve-inbound.test.js` (S7.03c) |
| 2.4 | [x] | `scripts/resolve-outbound.js`: element to its codes (primary and crosswalk, draft labelled) and a FHIR definition (not a resource, D7); `systems` filter with `missing` shown; `reviewedOnly`; `test/resolve-outbound.test.js`, including a round trip against 2.3 (S7.03d) |
| 2.5 | [x] | `scripts/mapping-coverage.js`: mapped, unmapped, wrong-system and composite elements, by element and by system (anchored, crosswalked, expected but missing), gap notes; `--json`, `--strict`; `test/mapping-coverage.test.js` (S7.03e) |
| 3.1 | [x] | `scripts/relation-schema.js` (type `relation-set`, five relation types, authored only), example `docs/examples/synthetic-fever-relations.json`, `test/relation-schema.test.js` |
| 3.3 | [x] | `scripts/check-relations.js` (dangling ends, cycles in requires, memberOf and involves, duplicates; draft sets warn, reviewed sets fail; `--strict`), CI step, `test/check-relations.test.js` |
| 3.2 | [x] | 7 draft elements (`core.fever`, `core.body-temperature`, `dm.type-2-diabetes`, `dm.hba1c`, `htn.hypertension`, `core.blood-pressure`, `core.body-mass-index`) and relation set `core.metabolic-risk-relations` (5 draft signals); `check-relations.js --strict` clean; `test/relations-authored.test.js` |
| 3.4 | [x] | `scripts/graph-queries.js` (`fromElement`, `fromDisease`, `fromAvailable`; by id and code, draft left out unless `includeDraft`), `test/graph-queries.test.js` |
| 4.1 | [x] | `scripts/form-schema.js` (type `form`: fields point at elements, exact dependencies, checked against each element's type and unit), draft `encyclopedia/form/core.vitals-form`, index checks it, `test/form-schema.test.js` (S7.05a) |
| 4.2 | [x] | `scripts/trajectory-schema.js` (type `trajectory-definition`: entry elements always a suggestion or an indication for assessment, ordered steps naming forms and elements, exact dependencies), draft `encyclopedia/trajectory-definition/core.fever-trajectory`, index checks that named elements and forms exist, `test/trajectory-schema.test.js` (S7.05b) |
| 4.3 | [x] | `scripts/support-schema.js` (type `decision-support-package`: trigger, eligibility and missing-data rules on elements, as data) and `scripts/cql-schema.js` (type `cql-library`: CQL text as data; static checks of header, codesystems and anchor codes against the listed elements; `compiled` is always `not-checked`, so "CQL compiles" is NOT verified), drafts `core.fever-support` and `core.fever-check`, index checks both, `test/support-schema.test.js`, `test/cql-schema.test.js` (S7.05c1, S7.05c2) |
| 4.4 | [x] | `scripts/analytics-spec-schema.js` (type `analytics-spec`: apps case and cohort, one measure input and group-by inputs on elements, six measure kinds, no formulas; inputs read against elements; optional related `ccis-market/1` package must exist), draft `encyclopedia/analytics-spec/dm.hba1c-recency`, index checks it, `test/analytics-spec-schema.test.js` (S7.05d) |
| 4.5 | [x] | `scripts/check-dependencies.js` (all artifact types: dependencies go down only terminology, element, form/CQL/support/spec, trajectory; cycles, missing, reviewed-on-draft are errors, deprecated a warning, newer version a note; `dependents` listed), CI step, `test/check-dependencies.test.js` (S7.05e). Versions stay exact (CONVENTIONS section 3); no version ranges were added |
| 4.6 | [x] | `scripts/check-governance.js` (one rule set over every file the index lists, all 8 types: provenance and license present, reviewer named when reviewed or published and absent on a draft, status values, index and file agree, `governance.reviewStatus` agrees with status; draft relations inside a reviewed artifact warn; reports only, marks nothing reviewed), CI step, `test/check-governance.test.js` (S7.05f). Real content: 30 artifacts, all draft, 0 errors |
| 5.1 | [x] | `scripts/build-native-package.js` (one generated file `encyclopedia/projections/native/package.json`: all indexed artifacts, content unchanged, source checksum beside each, no dates; `--check`; `verifyNativePackage`), CI step, `test/build-native-package.test.js` (S7.06a). Re-run it after every index change |
| 5.2 | [ ] | Part 1 done (S7.06b): `scripts/build-fhir-package.js` writes `encyclopedia/projections/fhir/package.json`: ObservationDefinition and ValueSet per element (anchor codes only, UCUM unit, draft stays draft and experimental), code system references by URI, composites skipped with a reason; `test/build-fhir-package.test.js`. Part 2 done (S7.06c): one PlanDefinition per trajectory (entry action keeps its label, steps in order, element inputs bound to the element's ValueSet, forms as urn references with no Questionnaire, due time as relatedAction offsetRange). Part 3 done (S7.06d): one Library per CQL library (optional export, not run by any app) (CQL text carried unchanged as base64 `text/cql`, not compiled or checked) and one Measure per analytics spec (kind, inputs as references, scoring only for proportion-in-range, no population criteria and no CQL invented). 5.2 stays open until 5.3 validates the output |
| 5.3 | [ ] | Partly done (S7.06e): `scripts/check-fhir-structure.js` reads every generated resource with the R4 model bundled in the HL7 validator jar and flags what R4 does not allow (found and fixed two errors: `status` on ObservationDefinition, `relatedArtifact` on a PlanDefinition action); needs the 200 MB jar (`VALIDATOR_JAR`), exits 2 "NOT RUN" without it; `test/check-fhir-structure.test.js`. The full HL7 validator (profiles, invariants, terminology) was NOT run: it needs the R4 core package from packages.fhir.org, which was unreachable. Stays open until it is run where that package is available |
| 6.1-6.5 | [ ] | |
| 7.1-7.4 | [ ] | |
| 8.1 | [ ] | In progress (S7.10a5, 2026-12-11): 30 elements and 5 relation sets now (slice relations added, draft); 8.1 content done, 8.2 to 8.4 open; target 20 to 30 |
| 8.2 | [ ] | Built (S7.10b4, 2026-12-11): `scripts/slice-e2e.js` runs all eight steps; it ends by listing what is not real: project (no HL7 validator jar), external suggestion (EMR to VCF is another repo), feedback (6.4, 6.5 not built). Stays open until the sub-rows are tested |
| 8.3 | [ ] | Review sheet prepared (S7.10c, in the EMR repo `docs/REVIEW_S7_10c.md`); waits for the owner |
| 8.4 | [x] | `docs/GAPS.md` (S7.10d, 2026-12-11): what works, what is draft, 16 gaps each with its row; `test/gaps.test.js` |

**Next task:** phase 4 (4.1 and on), or phase 2 (2.1 and on). Phases 0 and 1 are done; 3.1 to 3.4 and the VCF move (S6.16) are done. Phase 0 is done.

---

## FHIR EMR plan (added 2026-12-08)
A FHIR R4 EMR is planned beside this work. See [`FHIR_EMR_INTEGRATION.md`](FHIR_EMR_INTEGRATION.md). It does not change the task order in this file.
