# Publishing to the Marketplace

**Prototype. Synthetic data only. Not for clinical use.**
A passing check proves bytes, checksums and validation only. It does not prove who published an artefact or that it is clinically safe.

## What can be published
Elements (`contextual-element`), element groups, analytics packages, pathways and rule packs. A terminology package, a decision node and a terminology binding cannot be published yet (CCIS refusal M-002). An artefact with status `rejected` or `withdrawn` is refused (M-003). Never put patient data in an artefact: CCIS runs a screen on every string (M-004), and the screen is not a proof.

## How a bundle becomes a pull request
1. **Make the bundle.** The Studio will write a bundle (artefacts, an index fragment and a checksum manifest; Studio row F27). Until then, the CCIS `market-build` script and the CCIS code SDK produce the same files. Do not write artefact files or index entries by hand: bytes are canonical, and the index is generated.
2. **Branch and merge.** Fork or branch this repo. Add the bundle's market folder with `node scripts/merge-market.js --ccis <ccis-dir> --from <market-folder>`. It adds only new files under `artefacts/<id>/<version>.json`, rewrites `index.json` sorted with the CCIS code, and refuses a folder that does not load or that repeats an id and version already here. Do not merge by hand.
3. **Check locally** (needs a CCIS checkout at the commit pinned in `.github/workflows/ci.yml`):
   `node scripts/check-market.js --ccis <ccis-dir> --base origin/main`
4. **Open a pull request.** CI runs the same check. It must be green.
5. **Review.** A reviewer who is not the author reads the change (the full independence rule is row G5). Clinical wording needs a named clinician owner (ED-2); until one is named, everything here is demo content.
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
It does not sign anything (CCIS row 6.2, later). It does not judge clinical content. It does not check who the author is.
