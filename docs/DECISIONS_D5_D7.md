# Decision sheet: D5, D6, D7 (chunk 0.3)

**Prototype. Synthetic data only. Not for clinical use.** Prepared 2026-12-08 for the owner. **Nothing here is decided.** In `ENCYCLOPEDIA_PLAN.md` section 2 D5, D6 and D7 stay "Assumed, confirm" until the owner says so. Evidence is from `docs/ENCYCLOPEDIA_AUDIT.md` and a script run over the 12 `contextual-element` artefacts on 2026-12-08.

## What the repo shows today
- An existing `contextual-element` is a **set of fields** (45 fields in 12 sets), not one clinical concept. Each field has a `key` and, for 24 of them, a `concept` or `binding` with a code.
- Every one of those codes is in the `local` (19) or `ccis-demo` (5) code system. **No SNOMED CT, LOINC or RxNorm code exists in any element yet.**
- There is no interaction log, no relation layer and no projection. `fhir/` is copied from the two apps, and is not in `index.json`.
- CCIS cannot publish new types (M-002), and FHIR resources are not allowed as artefacts (ED-7, ED-20).

## D5: Element ID
**Question.** What identifies an element: an own stable id, or its SNOMED CT code?

| Option | Effect |
|---|---|
| A. Own stable id, SNOMED CT as a binding (the assumption) | Survives a retired SNOMED concept; works for composites such as "fever episode" that have no single code; same id pattern as today (`dm.glycaemic-monitoring`). Costs a binding table to maintain. |
| B. SNOMED CT code is the id | No id to invent, but retired concepts break ids, composites have none, and LOINC-only labs have no SNOMED code. |

**Recommendation: A.** Today's ids already follow it and no element carries a SNOMED code. The encyclopedia element is **one concept** with its own id (pattern in `docs/CONVENTIONS.md` section 2); existing field sets stay as they are and can point at elements later.

## D6: Relations in v1
**Question.** Authored only, or also derived from usage?

**Recommendation: authored only (the assumption).** There is no interaction log to derive from. Each relation carries source `authored`; the log (chunk 7.x) is built with room for `derived`, and `coOccursWith` waits for it. Reviewed knowledge is never rewritten automatically (principle 5).

## D7: Canonical schema
**Question.** Is the native schema canonical and FHIR generated from it, or the reverse?

**Recommendation: native canonical, FHIR generated (the assumption).** Files under `encyclopedia/projections/` are generated and never hand-edited (CONVENTIONS section 1). They hold definitions and bindings, not FHIR resources. `fhir/` keeps its role as byte copies from the two apps; reconciling it with the projection is chunk 5.x. ICD and local codes are crosswalk entries only, which agrees with EMR rule E-06 (ICD is never entered or stored there).

## One more choice, needed with D5 and D7
CONVENTIONS section 6 item 1: does the new element **extend** `contextual-element` in `ccis-market/1`, or live as its **own type** under `encyclopedia/`?
- **Own type (recommended).** Needs no CCIS release, leaves `index.json` and every released file alone, and a field set and a concept are different things. Cost: two words for "element"; the new type needs a name that is not `contextual-element` (for example `encyclopedia-element`), chosen in chunk 1.1.
- **Extend.** One word, but it needs a CCIS standard change and a CCIS release first, and mixes a field set with a concept.

## Wording to paste into section 2 when you confirm
- D5 | Element ID: own stable ID in the conventions pattern; SNOMED CT is a binding, never the ID. One element is one concept. | **Confirmed** (date)
- D6 | v1 relations are authored only; the interaction log is built so derived relations can be added later. | **Confirmed** (date)
- D7 | Canonical schema is native; FHIR is a generated projection (definitions and bindings, no FHIR resources). New elements are their own type under `encyclopedia/`, not an extension of `contextual-element`. | **Confirmed** (date)

**To answer:** reply "Confirm D5, D6, D7", or name the ones you change. Then S1.06c is a small edit to the plan and `DECISIONS`.
