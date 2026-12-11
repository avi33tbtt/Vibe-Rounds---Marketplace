# Connectome slices (S7.11a)

> **PROTOTYPE. Synthetic data only. Not for clinical use.** Format `vibe-connectome-slice/1`; checker `scripts/slice-schema.js` (`--selftest`, or give it a file).

A slice is the part of the connectome that touches **one package** (a pathway or a chart). It is published beside the package, and the install list names it in `slicePath`. Installing the package brings its slice, so an app needs no running connectome.

| Field | Meaning |
|---|---|
| `package` | the package it belongs to (`pathway` or `analytics-spec`, id, version); the package must also be a node |
| `nodes` | the things the slice names (element, group, pathway, form, rule, analytics-spec), no repeats |
| `edges` | relations around the package; the same fields and rules as a relation in a relation set; every end must be a node |
| `requirements` | per element: `atLeast` (a whole number), optional `everyHours`, `withinHours`: what data is needed and at what rhythm |
| `governance` | provenance, licence; a reviewer only when reviewed |

Rules: knowledge only, never patient data (every field is closed; an extra field is refused); a draft slice holds draft edges only and has no reviewer; co-occurrence never creates an edge; matching is by code, no LLM. Which files are published, and their checksums, are the install list's job (S7.12), not the slice's.
