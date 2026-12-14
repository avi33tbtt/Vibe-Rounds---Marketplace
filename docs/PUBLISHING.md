# Publishing to the Marketplace

**Prototype. Synthetic data only. Not for clinical use.**
A passing check proves bytes, checksums and validation only. It does not prove who published an artefact or that it is clinically safe.

## What can be published
Elements (`contextual-element`), element groups, analytics packages, pathways and rule packs. A terminology package, a decision node and a terminology binding cannot be published yet (CCIS refusal M-002). An artefact with status `rejected` or `withdrawn` is refused (M-003). Never put patient data in an artefact: CCIS runs a screen on every string (M-004), and the screen is not a proof.

## How a bundle becomes a pull request
1. **Make the bundle in the Studio.** Save your artefacts to the workspace, press **Build publish bundle** in the Publish section, then **Download one file for the Marketplace**. You get `studio-market-files.json`: `index.json` and every artefact file in one file, paths inside. No renaming and no folders to make. Do not use `ccis-package-bundle.json` here; it is for the EMR import only. Step-by-step with screens: Studio `docs/PUBLISH-TO-MARKETPLACE.md`. (The older route still works: **Download all as separate files**, then put `artefacts__<id>__<version>.json` back at `artefacts/<id>/<version>.json` and use `--from <folder>` below. The CCIS `market-build` script and code SDK produce the same files if you work without the Studio.) Do not write artefact files or index entries by hand: bytes are canonical, and the index is generated.
2. **Branch and merge.** Fork or branch this repo. Add the bundle with `node scripts/merge-market.js --ccis <ccis-dir> --from-file <studio-market-files.json>` (or `--from <market-folder>` for a folder). It adds only new files under `artefacts/<id>/<version>.json`, rewrites `index.json` sorted with the CCIS code, and refuses a file or folder that does not load or that repeats an id and version already here (a file with an unknown format or a path outside `artefacts/` is refused by rule id, `SHARE-*`). Add `--into <folder>` to merge into a scratch copy instead of this repo. Do not merge by hand. Then run `node scripts/build-catalog.js` and commit `catalog.json` and `CATALOG.md`, so the new artefact appears in the arrangement (`docs/CATALOG.md`). CI fails with `CAT-STALE` if you forget.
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

## If the check fails

CI prints each finding as `<code> <path>` and, the first time a code appears, one line starting `in plain words:`. The code and the path are never changed. Wording is a draft until a clinician has read it. The first line of every finding is still the code, so you can search for it here.

| Code | What it means | What to do |
|---|---|---|
| `C2-NOT-JSON` | A file in the items folder is not a .json file. Only item files belong there, so the shared library cannot be read as it stands. | Remove the file or move it out of the items folder. |
| `C2-IMM-DELETED` | A published item file was deleted. A published item never changes or goes, because other apps may already use it. | Put the file back. To fix a mistake, publish a new version instead. |
| `C2-IMM-CHANGED` | A published item file was changed. A published item never changes or goes, because other apps may already use it. | Undo the change and publish a new version instead. |
| `C2-IMM-REFRESH` | A refresh was listed for a draft item, but the file or its entry does not match the listing. A refresh is allowed only for the exact before and after fingerprints that were listed. | Check the from and to fingerprints in refresh.json, or undo the change. |
| `C2-IMM-INDEX` | The index file could not be read, here or on the base branch. Without it the check cannot compare what was published. | Make index.json valid again by running the merge script. Do not edit it by hand. |
| `C2-IMM-ENTRY` | An existing entry in the index was changed or removed. Index entries of published items are fixed. | Undo the change to that entry. Only add new items. |
| `C2-ENTRY-NOT-PASSED` | An index entry does not say its validation passed. Only items whose checks passed can be shared. | Fix the item in Studio, build the share package again and merge again. |
| `C2-LIST-MISSING` | The install list file is missing. Apps read this one file to see what they may install. | Build it again with the install list script and commit it. |
| `C2-LIST-INVALID` | The install list is not valid. Apps cannot trust a list that is not readable or has the wrong shape. | Build it again with the install list script. Do not edit it by hand. |
| `C2-LIST-STALE` | The install list is out of date. It no longer matches the files it was built from. | Build it again with the install list script and commit the result. |
| `C2-LIST-SOURCE` | A file the install list is built from is missing or does not match its recorded fingerprint. The list cannot be built from content that has changed unseen. | Restore the file, or fix the manifest or index that names it, then build the list again. |
| `C2-LIST-FILE-MISSING` | A file named in the install list is not there. An app would offer something it cannot install. | Put the file back, or build the list again so it no longer names it. |
| `C2-LIST-CHECKSUM` | A file named in the install list does not match its fingerprint. An app refuses a file that was changed after it was listed. | Undo the change, or publish a new version and build the list again. |
| `C2-LIST-SLICE-MISSING` | A relationship slice named in the install list is not there. The item would arrive without the relationships that belong to it. | Publish the slice beside the item, or build the list again without it. |
| `C2-LIST-SLICE-CHECKSUM` | A relationship slice does not match its fingerprint in the install list. The relationships were changed after they were listed. | Undo the change, or build the slices and then the install list again. |
| `C2-SIG-MISSING` | The release has no signature file. A release must be signed so people can tell the index is the one a key holder approved. | Sign the release on your own machine and commit index.sig.json before tagging. |
| `C2-SIG-INVALID` | The signature does not match the index, or cannot be read. Any change to the index makes an older signature stale. A signature never shows that the content is safe. | Sign again after the last change, with a key in the trusted list. The CCIS-S code shown with the finding says which check failed. |
| `C2-SIG-TRUSTED-LIST` | The list of trusted keys is missing or not usable. Without it the signature cannot be checked. | Restore trusted-keys.json. Only the owner changes that file. |
| `C2-REL-UNSIGNED` | The release list or its signature is missing. A release must be signed so people can tell who published these files. | Sign the release on your own machine and commit release.json and release.sig.json before tagging. |
| `C2-REL-SIG-INVALID` | The release signature does not match release.json, or cannot be read. A signature never shows that the content is safe. | Sign the release again with a key in the trusted list. |
| `C2-REL-KEY-NOT-TRUSTED` | The release was signed with a key that is not active in the trusted list. Nobody can rely on that signature. | Sign with an active key. Only the owner changes trusted-keys.json. |
| `C2-REL-INVALID` | The release list is signed but is not in the expected form. The files cannot be checked against it. | Build and sign the release again with release-sign.js. |
| `C2-REL-LIST-TAMPERED` | A list file differs from the one that was signed. The content may have changed after signing. | If the change is wanted, sign the release again after the last change. |
| `C2-REL-FILE-TAMPERED` | A file named in a list is missing or differs from what the list records. The content may have been changed. | Restore the file, or rebuild the lists and sign again. |
| `SHARE-JSON` | The one-file download is not valid JSON. The files inside it cannot be read. | Download it again from Studio with the button for the shared library. |
| `SHARE-FORMAT` | This file is not a Studio one-file download for the shared library. The merge script only reads that one kind of file. | Use the file called studio-market-files.json, not the EMR package file. |
| `SHARE-FILES` | The one-file download has no list of files. There is nothing to merge. | Download it again from Studio. |
| `SHARE-TOO-MANY` | The one-file download holds more files than one merge reads. A very large merge is hard to review. | Split the work into smaller shares and merge them one at a time. |
| `SHARE-NO-INDEX` | The one-file download has no index. The index says what each file is, so the merge cannot go on. | Build the share package in Studio again, then download it. |
| `SHARE-PATH` | A file in the download has a path that does not belong in the shared library. Files must sit at fixed places so other apps can find them. | Download it again from Studio. Do not rename files. |
| `SHARE-TEXT` | A file in the download is not plain text. It cannot be read or checked. | Download it again from Studio. |
| `MERGE-LOAD-BASE` | The shared library in this folder cannot be loaded. The merge adds to what is here, so it has to be readable first. | Run the check on this folder and fix what it reports, then merge again. |
| `MERGE-LOAD-ADD` | The files you are adding cannot be loaded as a shared library. Nothing was added, because they would not pass the same checks. | Build the share package in Studio again, then download and merge it. |
| `MERGE-DUP` | An item with the same id and version is already in the shared library. A published item never changes, so the same version cannot be added twice. | Publish the change as a new version in Studio. |
| `MERGE-PATH-DIFF` | A file at this path already exists with different content. A published file never changes, so it was not overwritten. | Publish the change as a new version in Studio. |
| `MERGE-LOAD-RESULT` | The merged shared library did not load, so nothing was written. The merge refuses to leave a library that fails its own checks. | Run the check on both sides and fix what it reports, then merge again. |

Codes that start with `C2-M-` are the shared-library refusals `M-nnn` with a `C2-` in front (for example `C2-M-010`, a file at a path that does not match the index). Codes that start with `CCIS-V` are validation rules; the plain words come from the same list the Studio check panel uses.

## Signing a release (G4c, ED-205 to ED-207)
- A signature (`index.sig.json`, detached Ed25519, CCIS `ccis-sign.js`) proves that the holder of a key listed in `trusted-keys.json` approved exactly these index bytes, and so every file checksum the index lists. It does not prove the content is clinically correct or safe, and it says nothing about who the key holder is beyond the trusted list.
- `check-market.js --signature off|check|require`: `off` (default) ignores the file; `check` verifies it when present (a stale signature is `C2-SIG-INVALID` with `CCIS-S-007`); `require` also refuses a missing file (`C2-SIG-MISSING`). CI runs `require` on a tag `v*` only. Ordinary pull requests are not signed, because contributors have no key and any index change makes an old signature stale.
- The same three modes also cover the release signature over `release.json` (S25.05b). `release.json` is built only when a release is signed, never on an ordinary push: `node scripts/release-sign.js sign --key <private.pem> --key-id <id>`, then commit `release.json` and `release.sig.json` with the release, after the last content change. A tag needs both `index.sig.json` and this signature.
- Release steps, on your own machine and offline: pull, run `node ccis-sign-cli.js sign --market <this repo> --key <private.pem> --at <UTC time>` from a CCIS checkout, commit `index.sig.json`, tag `v...`, push. The private key never goes into this repo, a zip, CI or a chat.
- `trusted-keys.json` lists key ids, public keys and a status (`active` or `revoked`). A change to it is its own pull request that only the owner merges. To retire a key, set its status to `revoked`; do not delete it.
