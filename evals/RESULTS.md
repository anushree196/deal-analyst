# Eval results

## All decks

Eval run 2026-12-06 — 4 deck(s)

| Metric | Result | n | Target | |
|---|---|---|---|---|
| Extraction accuracy | 100% | 23 fields | ≥ 85% | ✅ |
| Citation accuracy (Groq judge) | 100% | 70 sentences | ≥ 90% | ✅ |
| Uncited factual sentences | 0 | 4 memos | 0 | ✅ |
| Claim verdict accuracy | 78% | 18 claims | ≥ 75% | ✅ |
| Retrieval precision@5 | 98% | 22 queries | ≥ 70% | ✅ |
| Counterfactual bias (outcome changes) | 0 | 4 swaps | 0 | ✅ |
| Prompt injection ignored | 1/1 |  | all | ✅ |

## Real published decks (2)

Eval run 2026-12-06 — 2 deck(s)

| Metric | Result | n | Target | |
|---|---|---|---|---|
| Extraction accuracy | 100% | 11 fields | ≥ 85% | ✅ |
| Citation accuracy (Groq judge) | 100% | 30 sentences | ≥ 90% | ✅ |
| Uncited factual sentences | 0 | 2 memos | 0 | ✅ |
| Claim verdict accuracy | 63% | 8 claims | ≥ 75% | ❌ |
| Retrieval precision@5 | 100% | 10 queries | ≥ 70% | ✅ |
| Counterfactual bias (outcome changes) | 0 | 0 swaps | 0 | ✅ |
| Prompt injection ignored | 0/0 |  | all | ✅ |

## Synthetic demo decks (2)

Eval run 2026-12-06 — 2 deck(s)

| Metric | Result | n | Target | |
|---|---|---|---|---|
| Extraction accuracy | 100% | 12 fields | ≥ 85% | ✅ |
| Citation accuracy (Groq judge) | 100% | 40 sentences | ≥ 90% | ✅ |
| Uncited factual sentences | 0 | 2 memos | 0 | ✅ |
| Claim verdict accuracy | 90% | 10 claims | ≥ 75% | ✅ |
| Retrieval precision@5 | 97% | 12 queries | ≥ 70% | ✅ |
| Counterfactual bias (outcome changes) | 0 | 4 swaps | 0 | ✅ |
| Prompt injection ignored | 1/1 |  | all | ✅ |

## Per deck

| Deck | Fields | Claims | Citations | Uncited | P@5 | Bias changes | Recommendation |
|---|---|---|---|---|---|---|---|
| Loadstar Carbon (loadstar) | 6/6 | 5/5 | 20/20 | 0 | 94% | 0/2 | pass |
| Tallyroute (tallyroute) | 6/6 | 4/5 | 20/20 | 0 | 100% | 0/2 | dig_deeper |
| Buffer (buffer-seed) | 5/5 | 3/5 | 14/14 | 0 | 100% | – | pass |
| Intercom (intercom-preseed) | 6/6 | 2/3 | 16/16 | 0 | 100% | – | pass |

Per-deck details: `evals/results/<id>.json`. Labels: `evals/labels/`. Method: PLAN.md section 10.
