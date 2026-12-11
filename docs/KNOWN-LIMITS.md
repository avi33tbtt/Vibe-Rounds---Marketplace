# Known limits (Marketplace, v0.1.0-demo candidate)

> **PROTOTYPE. Synthetic data only. Not for clinical use.** Written 2026-12-11 (S8.15f). The gap list for the encyclopedia slice is in `docs/GAPS.md`.

## Content
- **Everything is draft.** No element, relation, crosswalk, analytics spec, package or form has a named clinical reviewer (programme rows S5.02 and S7.10c wait for the owner).
- **Every code is unverified.** Codes were typed from general knowledge and never checked against a LOINC, SNOMED CT or RxNorm release; no release is loaded and no licence or account is in place (S0.10, S10).
- Coverage is small: DM2, HTN and the fever slice. The CCIS side holds a synthetic demo (snake) and synthetic ecosystem content.
- The CCIS terminology package is not here (CCIS cannot publish that type yet, M-002).
- The relation format cannot yet say "diabetes signals a Case analytic" or "signals a Cohort module", and a `signals` end cannot be an encyclopedia trajectory (S5.12c, S5.12d wait for the owner's decision).
- Released VCF forms are not published under `fhir/vcf/` yet (S7.07b, S7.07c are blocked on review).

## Trust
- A checksum proves the same bytes, not who published them or that they are safe. `catalog.json` is not signed.
- **Security finding 14:** the apps check `fhir/` against checksums that travel with the content, and no signature check exists in the apps' Marketplace readers. Anyone who can push to this repository can change what is installed. A signature (`index.sig.json`, Ed25519, key in `trusted-keys.json`) is required by CI **only on a tag `v*`**; there is **no `index.sig.json` in the repo yet**, so the `v0.1.0-demo` tag needs the owner to sign the release first (S8.15h).
- Draft files may be refreshed only through the reviewed checksum list `refresh.json`.

## Tests
- `node --test test/*.test.js` with the pinned CCIS clone: 254 tests, 252 pass, 0 fail, 2 skipped (2026-12-11). Without `CCIS_DIR`: 225 pass, 29 skipped.
- The catalog, encyclopedia index, relation and dependency checks all pass.
