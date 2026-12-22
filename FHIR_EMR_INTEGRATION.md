# FHIR EMR integration: what it means for this repo

> **Scope (owner 2026-12-22):** Holds released forms, analytics and one form card per form (F02, F03, F07). Plan and tracker: [M19](https://github.com/avi33tbtt/Vibe-Rounds---EMR/blob/main/program/plan/M19.md).

Date: 2026-12-08. Master plan: `PLAN.md` in the proposed repo `VibeRounds-EMR-FHIR` (file `EMR_PLAN.md` until that repo exists). If this note and the master disagree, the master wins.
These rows are **not** part of this repo's "do next" order until the owner asks for one by id.

## The idea, so it stays intact
- **FHIR stack:** new FHIR R4 EMR, VCF, VCC-FHIR, the `fhir/` part of the Marketplace, case and cohort analytics.
- **CCIS side (already there):** EMR Enhancer, Clinical Intelligence Studio, native CCIS and `ccis-market/1`.
- **Coding:** SNOMED CT for everything except LOINC for labs (and vital signs) and RxNorm for drugs.
- **Data:** the EMR is the only writer of clinical records. It feeds de-identified rows into `fhir_*_emr` tables with the analytics apps' schema.
- **UI standard:** the case and cohort analytics apps.

## Rows for this repo
- [ ] **EMR-1** Report any `fhir/` package that matches a concept only by ICD10 or local code; add the SNOMED CT, LOINC or RxNorm code as a new version at the source app.
- [x] **EMR-2** Reconcile D2 ("external gets no FHIR SDC forms"): the new FHIR EMR is treated as part of our own stack and uses VCF forms. Confirmed by the owner 2026-12-08 (EMR programme D-05); recorded in `ENCYCLOPEDIA_PLAN.md` section 2.
- [x] **EMR-3** D3 stands: ICD and local codes are crosswalks only. Confirmed by the owner 2026-12-08 (EMR programme D-07); recorded in `ENCYCLOPEDIA_PLAN.md` section 2.

`ccis-market/1` and everything under `artefacts/` is unchanged.
