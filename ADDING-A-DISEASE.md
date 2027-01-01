# Adding a disease

Synthetic data only. New content is `demo`, not clinically reviewed. Never guess a code: use `000000`.

`<id>` is lower case letters, digits and `-`, the same in every file. COPD is the example to copy.

## 1. Files
Add the parts the disease needs. Change `key`, `title`, codes, labs, drugs and text in each; in a copy, no COPD code or number should remain unless it is meant.

| App | Copy | To |
|---|---|---|
| Case | `fhir/case/pathways/copd.json` | `fhir/case/pathways/<id>.json` |
| Case | `fhir/case/profiles/copd.json` | `fhir/case/profiles/<id>.json`, with `template` set to the pathway's `key` |
| Cohort | `fhir/cohort/modules/copd.json` | `fhir/cohort/modules/<id>.json` |

Inside the copies, also rename what carries `copd`: `condition`, analytic names such as `copd-review` in `summary`, `charts` and `drillCodes`, and `appliesWhen`. The pathway's steps may use only analytics the Case app has.

A version 2 Cohort module (`vibe-rounds-disease-module/2`) also needs `fhir/cohort/modules/rules/<id>.rules.json`, pinned inside the module. Copy `dm2` for that; the COPD example is version 1.

## 2. Lists and checksums
```
node scripts/update-checksums.js
node scripts/catalog-diseases.js
node scripts/navigation.js
node scripts/update-checksums.js
```
The first lists the new files in `fhir/manifest.json` and refreshes every checksum. The second adds the disease to `catalog.json`'s `diseases`. Never edit a checksum by hand.

`navigation.js` rebuilds `fhir/navigation.json`, the order the apps show. A new form also needs its disease and journey stage in `navigation-forms.json` (`first-visit`, `follow-up`, `monitoring`, `yearly-review`, `other`). CI fails if the file is out of date.

Optional: to show a pathway or analytic in the browsable `sections` of `catalog.json`, copy a COPD entry there by hand, raise `counts.entries` and `counts.fhir`, and run both commands again.

## 3. Check
```
for f in scripts/check*.js scripts/check*.mjs; do case $f in *.test.*) node --test $f;; *) node $f;; esac || echo FAIL $f; done
```
`check-content.js` checks required fields. It cannot tell whether a code or number is right, or whether an app accepts your files. So also point a test copy of each app at your branch, install the disease and open it with synthetic patients.

## 4. Send it
Commit on a branch and open a pull request.
