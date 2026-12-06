# Contributing to the Marketplace

**Prototype. Synthetic data only. Not for clinical use.**

## Rules

1. **Synthetic content only.** Never add patient data.
2. **Independence rule.** An author is never the reviewer of the same artefact. Whoever built or changed an artefact (in the Studio, with `market-build`, or by hand) cannot be the reviewer of that pull request, and cannot merge on their own approval. The reviewer's name is written in the pull request.
3. **Released artefacts are immutable.** Do not edit a released file; publish a new version. The only exception is refreshing a draft through `refresh.json` (exact `from` and `to` checksums, draft entries only).
4. **No clinical claim** without a named clinician owner who has reviewed the wording (ED-2). Until then everything here is demo content.
5. **Artefacts come from a Studio bundle or the CCIS `market-build` script.** Do not hand-edit them. How a bundle becomes a pull request is in `docs/PUBLISHING.md`.
6. **No licensed code lists** and no FHIR resources as artefacts (ED-7, ED-20).
7. **Text in artefacts is untrusted** and shown as plain text only.
8. **FHIR content comes from `scripts/import-fhir.js`**, from a clean commit of the app. Do not hand-edit anything under `fhir/`, `catalog.json` or `CATALOG.md`; they are generated (`docs/CATALOG.md`).

## Pull request checklist

- [ ] CI is green (`check-market`, catalog check and tests).
- [ ] Reviewer is not the author; reviewer's name is in the pull request.
- [ ] No existing released file changed (checksums of released entries unchanged).
- [ ] Every new entry has its checksum in `index.json`.
- [ ] Index signature verifies against `trusted-keys.json` for a non-draft release.
- [ ] The Studio security checklist (`docs/SECURITY-REVIEW-MARKETPLACE.md` in the Studio repo) was followed.

## Release checklist

1. `check-market` passes with signature `require`.
2. Reviewer record filled in by someone who did not author the content.
3. Clinician owner reviewed the wording, or the release notes say content is demo only.
4. Tag pushed by the owner; version recorded in the ecosystem version table (Studio row G9).
