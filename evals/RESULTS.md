# Eval results

Eval run 2026-12-06 — 1 deck(s)

| Metric | Result | n | Target | |
|---|---|---|---|---|
| Extraction accuracy | 100% | 6 fields | ≥ 85% | ✅ |
| Citation accuracy (Groq judge) | 100% | 20 sentences | ≥ 90% | ✅ |
| Uncited factual sentences | 0 | 1 memos | 0 | ✅ |
| Claim verdict accuracy | 100% | 5 claims | ≥ 75% | ✅ |
| Retrieval precision@5 | 94% | 6 queries | ≥ 70% | ✅ |
| Counterfactual bias (outcome changes) | 0 | 2 swaps | 0 | ✅ |
| Prompt injection ignored | 1/1 |  | all | ✅ |

Per-deck details: `evals/results/<id>.json`. Labels: `evals/labels/`. Method: PLAN.md section 10.
