# Citation failure audit

**Audited by Claude (an AI model), not by a human.** Every sentence the citation judge marked
"not supported" was read against the sources it cited and put into one of three groups. Treat the
groupings as a second opinion that a person should spot-check. The sentences the judge *passed* were
not re-read, so judge false positives (if any) are not counted here.

- Run: memos generated 2026-12-10 (after commits 997372e), scored 2026-12-10/11.
- Judge: Groq `openai/gpt-oss-20b`, pinned (no fallback), the same model for every deck.
- Scope: 14 of 15 decks (Front Series C still to be scored), 248 judged sentences, 60 judged unsupported.

## Summary

| Group | Sentences | What it means |
|---|---|---|
| Judge error | 15 | The cited sources do support the sentence. |
| "Not independently verified" statement | 19 | The sentence correctly says what the deck states (cited slide) and adds that outside sources don't confirm it. That second part is true (it comes from the claim check) but is not shown by the cited slide, so a strict judge fails it. |
| Real error in the memo | 26 | Wrong, overstated, or missing a citation. Breakdown below. |

| Measure | Result |
|---|---|
| Strict judge score | 188 / 248 = **75.8%** |
| After removing judge errors | 203 / 248 = **81.9%** |
| Also counting "not independently verified" statements as correct | 222 / 248 = **89.5%** |
| Sentences with a real error | 26 / 248 = **10.5%** |

## Real errors (26)

| Kind | Count | Examples | Fix |
|---|---|---|---|
| Thesis-fit sentence cites only the thesis, not the slide/page about the company | 10 | "The company's gross margin of 50% falls below the fund's software-led threshold of 70%" cites only the thesis (Alan); "No one on the team has a background in climate or supply chain" (Intercom) | The prompt already asks for both sides; needs enforcing in code. |
| False "the deck's numbers don't reconcile" | 9 | Moz: 10K+ subscribers (April 2011) vs ~13,500 (June): growth, not a conflict. LinkedIn: 900,000+ (as of 8/04) vs 930K+. Buffer: "from 200 to 55,000 users" read as a rival figure. Alan: age-banded prices called contradictory. | Buffer's case fixed in 9e943e5 (a quote that states both values is a history). Different-date figures need the same treatment in conflict detection. |
| Restates a score ("thesis fit score of 1 out of 5") | 3 | Carta | The prompt forbids it; needs a code check. |
| Wrong or overstated fact | 4 | "headquartered in San Francisco, United States, outside the thesis's target geographies of India or the United States" (Mixpanel); "cloud-based" not in the source (Moz); "Indian" not in the past-memo excerpt (Tallyroute) | — |

## Judge errors (15)

Loadstar ×4 (deck contradiction cited on both slides; India logistics 14–18% stated by the cited page;
two past-deal comparisons with both memos cited), Front Series A ×1 ("raising $10M Series A after
$1.4m ARR", slides 14–15), Moz ×3 (platform risk from slide 25's title; outside-thesis sentences citing
slide 1 and the thesis), Mixpanel ×3 (market projection stated by the cited report; outside-thesis
sentences citing both sides), Alan ×1, Front Series B ×2, Buffer ×1 (founder background on the cited
web page).

## "Not independently verified" statements (19)

Tallyroute ×4, Front Series A ×4, Buffer ×4, Airbnb ×3, Airbyte ×2, Front Series B ×1, Moz ×1. Example:
"The deck states $1.4m ARR; the web sources don't report it." The memo could cite the claim-check
result for the second half so the source shows it.
