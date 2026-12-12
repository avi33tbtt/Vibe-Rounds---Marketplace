# Fever pack synthetic cases

PROTOTYPE. Synthetic data only. Not for clinical use.

Four patients (`generated/`), one per outcome, made from `rules.json`. Regenerate with the recorded date:

    node scripts/pack-cases.js packs/fever/cases/rules.json --today 2026-12-13

Check they are current: `node scripts/pack-cases.js packs/fever/cases/rules.json --check`.
