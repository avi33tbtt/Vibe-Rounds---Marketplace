# Package format v2 (S25.02 / W73)

> **PROTOTYPE. Synthetic data only. Not for clinical use.**

Design and evidence: `docs/PACKAGE_V2_DESIGN.md` in the EMR repo (P1 to P4, answers recorded in its section 7).

**One schema, additive.** No `format` string changed (changing one makes every old reader refuse the whole Marketplace). A list may carry `schemaRev: 2`. Every new field is optional; an entry without them reads as before (publisher `unknown`, origin `human`, level `draft`, unsigned).

| Where | What |
|---|---|
| `scripts/package-v2-schema.js` | the one place for the new fields, types, blocks, permission classes and capabilities |
| `scripts/install-list-schema.js` | accepts `schemaRev` and the optional fields on an entry |
| `scripts/check-governance.js` | reviewer may be text (today) or `{ name, role, body? }`; level `endorsed` needs `endorsedBy`; an `ai-draft` above draft is an error |
| `scripts/build-encyclopedia-index.js` | accepts the three new types; copies `publisher` and `origin` to the index entry when a file has them |

Optional fields: `publisher`, `origin` (`human`, `ai-draft`, `imported`), `companions`, `technicalCheck`, `runtime { requires }`, `compatibleApps`. New types: `clinical-rule`, `agentic-workflow`, `hybrid`, with blocks `runtime`, `safety` (permission class), `testCases`, and optionally `interop`, `humanReview`.

Permission ladder (lowest first): `read`, `evaluate`, `alert`, `task`, `patient-message`, `record-write`, `order`. Default deny above `alert`; refusing at install is the EMR's job (S25.06, S28.02), not this checker's. Capabilities: a closed list (`rule-eval`, `agent-exec`). A technical check never raises a clinical level.

**Not done here** (later rows): the live lists do not yet carry `schemaRev` or any publisher; no signature (`release.json`, W76); the install key with a publisher (W74); the EMR's trust policy (W77). A terminology record's own `publisher` (the code-system owner) is not read as the package publisher.

**S25.03 (W74).** Identity is (publisher, kind, id, version). The install-list checker refuses a duplicate inside one publisher (no publisher counts as `unknown`); two publishers may offer the same kind, id and version. The EMR key is `type|id|version` without a publisher and `type|id|version|publisher` with one.

**S25.04 (W75).** `scripts/check-governance.js` rule `review-record`: `reviewed`, `published` and `endorsed` need `governance.reviewer { name, role }`, `governance.reviewedOn` (YYYY-MM-DD, not after today) and `governance.scope`. A draft carries none of `reviewedOn`, `scope`, `endorsedBy`. An `ai-draft` is refused above `draft` while `governance-policy.json` says 0 (see S25.04b below). A passing `technicalCheck` never makes an item reviewed. Not covered: the install-list statuses `reviewed` of three VCF forms (Q6), which are shown as draft in the EMR (S25.07).

**S25.04b: governance policy (D-26n).** `governance-policy.json` holds `clinicalReviewersRequired` and `clinicianRoles`. **0 means unclear** (governance is not planned: who counts as a clinician, how many, which roles), and it is the default; it is also what a missing or invalid file means. While it is 0 an item with `origin: ai-draft` stays `draft`, even with a full review record. The policy is active only with a number of 1 or more AND a non-empty `clinicianRoles`; then an ai-draft may go above draft when `governance.reviewer` plus optional `governance.coReviewers` ({ name, role }) hold at least that many distinct named people in a clinician role. Setting the policy is task G1 in `program/LAST_OPEN_TASKS.md` of the EMR repo.
