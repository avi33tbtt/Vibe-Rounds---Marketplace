# Vibe Rounds Marketplace

**Prototype. Synthetic data only. Not for clinical use.**
A checksum proves the same bytes, not who published them or that they are safe. Nothing here has been clinically reviewed.

## What this is
The shared store of published CCIS artefacts (elements, analytics packages, pathways) for the Vibe Rounds apps: the [Clinical Intelligence Studio](https://github.com/avi33tbtt/Vibe-Rounds---Clinical-Intelligence-Studio) publishes here, the [EMR Enhancer](https://github.com/avi33tbtt/Vibe-Rounds---EMR-Enhancer-App) and [CCIS](https://github.com/avi33tbtt/Vibe-Rounds---CCIS) read from here.

**No patient data, ever.** Only definitions, code, docs and synthetic fixtures belong in this repo.

## Layout
The market is in format `ccis-market/1` and lives at the repo root, because Pages serves the root:

- `index.json`: one entry per released artefact (id, type, version, checksum, validation record, references).
- `artefacts/<id>/<version>.json`: the artefact in canonical bytes. `sha256sum` of the file is its checksum.
- `.gitattributes` (`* -text`): no line-ending changes, because the bytes are the checksum.

Address once Pages is live: `https://avi33tbtt.github.io/Vibe-Rounds---Marketplace/index.json`

## Rules
- A released file never changes. A change is a new version.
- Content is synthetic demo content until a named clinician owner reviews it.
- Draft files may be refreshed only through the reviewed checksum list `refresh.json` (ED-192); see `docs/PUBLISHING.md`.
- See `CONTRIBUTING.md` and `docs/PUBLISHING.md`.

## Status
The files are the synthetic snake demo (copied byte for byte from CCIS `market/`) and the synthetic ecosystem content from CCIS `market-ecosystem/`: 11 elements, 3 pathways (`basic-emr`, `dm`, `ckd`), the `dm-ckd` element group, the composed `dm-ckd` pathway and six analytics packages (refreshed 2026-11-30, see `refresh.json`), 28 ecosystem entries in all. The terminology package is not here: CCIS cannot publish that type yet (M-002). All of it is draft demo content. CI runs on every push and pull request (`.github/workflows/ci.yml`). How to publish is in `docs/PUBLISHING.md`.
