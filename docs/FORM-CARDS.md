# Form cards

> Prototype. Synthetic data only. Not for clinical use.

`cards/<formId>.json` links one published form to the contexts that suggest it and to its analytics. Check: `node scripts/check-cards.js`.

```json
{ "format": "vibe-form-card/1", "formId": "hba1c", "formVersion": 1, "status": "draft",
  "contexts": [{ "system": "http://snomed.info/sct", "code": "44054006", "display": "Type 2 diabetes mellitus", "rule": "plain words, copied from VCF" }],
  "caseAnalytics": [], "cohortAnalytics": [] }
```

- The form and version must be in `fhir/vcf/manifest.json`; analytics ids must be in `fhir/manifest.json` (`case.analytics`, `cohort.analytics`).
- Empty lists are valid. Created an analytic for a form? Add its id to the card and run the check.
- VCF owns the suggestion rules; `rule` is only a readable copy.

## Checksums
`cards.json` lists every card with its sha256. After changing a card run `node scripts/check-cards.js --write`; CI fails when it is stale.
