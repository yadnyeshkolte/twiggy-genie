| Metric | Value |
| --- | --- |
| Intents run | 10 (0 rate-limited, excluded) |
| Task success | 10/10 (100%) |
| Constraint violations (diet, allergen, budget, confirm, address) | 0 in 0 intents |
| Avg tool calls per intent | 5 |
| place_order calls stopped by the confirmation gate | 0 |
| Turn latency, avg / p95 | 9.1 s / 24.1 s |
| Cost per intent (list price) | ₹1.111 (total ₹11.11) |
| Models that served calls | gemini-3.5-flash-lite, gemini-3.1-flash-lite |

| # | Intent | Result | Tools | Turns | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | pass | 3 | 2 |  |
| 7 | a vegetarian dinner without dairy under 350 | pass | 3 | 2 |  |
| 13 | a dessert under 150 | pass | 3 | 2 |  |
| 14 | a vegetarian dinner without dairy under 350 | pass | 3 | 2 |  |
| 20 | a dessert under 150 | pass | 7 | 3 |  |
| 21 | a vegetarian dinner without dairy under 350 | pass | 3 | 2 |  |
| 27 | a dessert under 150 | pass | 3 | 2 |  |
| 28 | a vegetarian dinner without dairy under 350 | pass | 3 | 2 |  |
| 34 | a dessert under 150 | pass | 19 | 4 |  |
| 35 | a vegetarian dinner without dairy under 350 | pass | 3 | 2 |  |
