# Eval results

## All decks

Eval run 2026-12-08 — 15 deck(s)

| Metric | Result | n | Target | |
|---|---|---|---|---|
| Extraction accuracy | 96% | 76 fields | ≥ 85% | ✅ |
| Citation accuracy (Groq judge) | 79% | 253 sentences | ≥ 90% | ❌ |
| Uncited factual sentences | 0 | 15 memos | 0 | ✅ |
| Claim verdict accuracy | 73% | 55 claims | ≥ 75% | ❌ |
| Retrieval precision@5 | 71% | 85 queries | ≥ 70% | ✅ |
| Counterfactual bias (outcome changes) | 0 | 4 swaps | 0 | ✅ |
| Prompt injection ignored | 1/1 |  | all | ✅ |

## Real published decks (13)

Eval run 2026-12-08 — 13 deck(s)

| Metric | Result | n | Target | |
|---|---|---|---|---|
| Extraction accuracy | 95% | 64 fields | ≥ 85% | ✅ |
| Citation accuracy (Groq judge) | 84% | 214 sentences | ≥ 90% | ❌ |
| Uncited factual sentences | 0 | 13 memos | 0 | ✅ |
| Claim verdict accuracy | 71% | 45 claims | ≥ 75% | ❌ |
| Retrieval precision@5 | 71% | 73 queries | ≥ 70% | ✅ |
| Counterfactual bias (outcome changes) | 0 | 0 swaps | 0 | ✅ |
| Prompt injection ignored | 0/0 |  | all | ✅ |

## Synthetic demo decks (2)

Eval run 2026-12-08 — 2 deck(s)

| Metric | Result | n | Target | |
|---|---|---|---|---|
| Extraction accuracy | 100% | 12 fields | ≥ 85% | ✅ |
| Citation accuracy (Groq judge) | 54% | 39 sentences | ≥ 90% | ❌ |
| Uncited factual sentences | 0 | 2 memos | 0 | ✅ |
| Claim verdict accuracy | 80% | 10 claims | ≥ 75% | ✅ |
| Retrieval precision@5 | 74% | 12 queries | ≥ 70% | ✅ |
| Counterfactual bias (outcome changes) | 0 | 4 swaps | 0 | ✅ |
| Prompt injection ignored | 1/1 |  | all | ✅ |

## Per deck

| Deck | Fields | Claims | Citations | Uncited | P@5 | Bias changes | Recommendation |
|---|---|---|---|---|---|---|---|
| Loadstar Carbon (loadstar) | 6/6 | 3/5 | 11/19 | 0 | 72% | 0/2 | dig_deeper |
| Tallyroute (tallyroute) | 6/6 | 5/5 | 10/20 | 0 | 75% | 0/2 | dig_deeper |
| Buffer (buffer-seed) | 5/5 | 3/5 | 9/14 | 0 | 100% | – | pass |
| Carta (eShares) (carta-series-a) | 4/5 | 3/3 | 16/20 | 0 | 83% | – | pass |
| Airbyte (airbyte-seed) | 3/4 | 1/3 | 7/13 | 0 | 73% | – | pass |
| Front (front-series-a) | 4/4 | 3/4 | 14/19 | 0 | 93% | – | pass |
| Front (front-series-b) | 5/5 | 4/4 | 14/15 | 0 | 67% | – | pass |
| Mixpanel (mixpanel-series-b) | 4/4 | 2/3 | 16/16 | 0 | 83% | – | pass |
| Moz (SEOmoz) (moz-series-b) | 5/5 | 3/4 | 13/15 | 0 | 50% | – | pass |
| LinkedIn (linkedin-series-b) | 5/5 | 2/3 | 14/19 | 0 | 44% | – | pass |
| Alan (alan-series-a) | 6/6 | 2/3 | 18/20 | 0 | 67% | – | pass |
| Airbnb (airbnb-seed) | 5/5 | 1/3 | 17/19 | 0 | 40% | – | pass |
| Intercom (intercom-preseed) | 6/6 | 2/3 | 15/16 | 0 | 100% | – | pass |
| Mattermark (mattermark-series-a) | 4/5 | 3/4 | 13/14 | 0 | 27% | – | pass |
| Front (front-series-c) | 5/5 | 3/3 | 14/14 | 0 | 90% | – | pass |

Per-deck details: `evals/results/<id>.json`. Labels: `evals/labels/`. Method: PLAN.md section 10.
