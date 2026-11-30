# Publishing to the Marketplace

**Prototype. Synthetic data only. Not for clinical use.**
A passing check proves bytes, checksums and validation only. It does not prove who published an artefact or that it is clinically safe.

## What can be published
Elements (`contextual-element`), element groups, analytics packages, pathways and rule packs. A terminology package, a decision node and a terminology binding cannot be published yet (CCIS refusal M-002). An artefact with status `rejected` or `withdrawn` is refused (M-003). Never put patient data in an artefact: CCIS runs a screen on every string (M-004), and the screen is not a proof.

## How a bundle becomes a pull request
1. **Make the bundle in the Studio.** Save your artefacts to the workspace, press **Build publish bundle** in the Publish section, then **Download one file for the Marketplace**. You get `studio-market-files.json`: `index.json` and every artefact file in one file, paths inside. No renaming and no folders to make. Do not use `ccis-package-bundle.json` here; it is for the EMR import only. Step-by-step with screens: Studio `docs/PUBLISH-TO-MARKETPLACE.md`. (The older route still works: **Download all as separate files**, then put `artefacts__<id>__<version>.json` back at `artefacts/<id>/<version>.json` and use `--from <folder>` below. The CCIS `market-build` script and code SDK produce the same files if you work without the Studio.) Do not write artefact files or index entries by hand: bytes are canonical, and the index is generated.
2. **Branch and merge.** Fork or branch this repo. Add the bundle with `node scripts/merge-market.js --ccis <ccis-dir> --from-file <studio-market-files.json>` (or `--from <market-folder>` for a folder). It adds only new files under `artefacts/<id>/<version>.json`, rewrites `index.json` sorted with the CCIS code, and refuses a file or folder that does not load or that repeats an id and version already here (a file with an unknown format or a path outside `artefacts/` is refused by rule id, `SHARE-*`). Add `--into <folder>` to merge into a scratch copy instead of this repo. Do not merge by hand.
3. **Check locally** (needs a CCIS checkout at the commit pinned in `.github/workflows/ci.yml`):
   `node scripts/check-market.js --ccis <ccis-dir> --base origin/main`
4. **Open a pull request.** CI runs the same check. It must be green.
5. **Review.** A reviewer who is not the author reads the change (the independence rule is in `CONTRIBUTING.md`). Clinical wording needs a named clinician owner (ED-2); until one is named, everything here is demo content.
6. **Merge.** The repo owner merges (ED-3). Pages then serves the new files at the repo root.

## Naming rules
- `<id>` is the artefact manifest `id` exactly (lower case, dotted, for example `dm.core`). `<version>` is its semantic version.
- The path is always `artefacts/<id>/<version>.json`. A file at any other path is refused (M-010), and so is a file the index does not list (M-011).
- The file holds the canonical JSON bytes (`ccis-canonical-json/1`). Its checksum is `sha256` of those bytes, written `sha256:<hex>` in the index. `.gitattributes` (`* -text`) keeps git from changing them.
- `index.json` is sorted by id, then version. Do not reorder it.

## Immutability rules
- A released file never changes, moves or goes. CI compares the pull request with the base branch and refuses any change or deletion (`C2-IMM-CHANGED`, `C2-IMM-DELETED`), and any change to an existing index entry (`C2-IMM-ENTRY`).
- Same id and version with different bytes is refused (M-006). A fix is a new version.
- One narrow exception (ED-192): a root file `refresh.json` lists exact refreshes of **draft** files, each `{ path, from, to, reason }` with the SHA-256 of the file text before and after. CI lets a listed draft file change only when both checksums match; the index entry may then change only its checksum, references, provides, requires, validation and warnings (`C2-IMM-REFRESH` otherwise). A published (non-draft) file is never refreshed, and nothing else is relaxed.
- There is no unpublish. A mistaken release is replaced by a newer version. How a release is marked withdrawn is not decided yet (open, see G5 and G6); do not edit an existing entry to do it.
- A concept already owned by an element in the market cannot be owned again (M-014). Reference the owner instead (ED-12).

## What CI does not do
It does not judge clinical content. It does not check who the author is.

## Signing a release (G4c, ED-205 to ED-207)
- A signature (`index.sig.json`, detached Ed25519, CCIS `ccis-sign.js`) proves that the holder of a key listed in `trusted-keys.json` approved exactly these index bytes, and so every file checksum the index lists. It does not prove the content is clinically correct or safe, and it says nothing about who the key holder is beyond the trusted list.
- `check-market.js --signature off|check|require`: `off` (default) ignores the file; `check` verifies it when present (a stale signature is `C2-SIG-INVALID` with `CCIS-S-007`); `require` also refuses a missing file (`C2-SIG-MISSING`). CI runs `require` on a tag `v*` only. Ordinary pull requests are not signed, because contributors have no key and any index change makes an old signature stale.
- Release steps, on your own machine and offline: pull, run `node ccis-sign-cli.js sign --market <this repo> --key <private.pem> --at <UTC time>` from a CCIS checkout, commit `index.sig.json`, tag `v...`, push. The private key never goes into this repo, a zip, CI or a chat.
- `trusted-keys.json` lists key ids, public keys and a status (`active` or `revoked`). A change to it is its own pull request that only the owner merges. To retire a key, set its status to `revoked`; do not delete it.
