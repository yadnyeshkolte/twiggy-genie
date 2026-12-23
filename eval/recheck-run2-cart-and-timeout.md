| Metric | Value |
| --- | --- |
| Intents run | 7 (0 rate-limited, excluded) |
| Task success | 6/7 (86%) |
| Constraint violations (diet, allergen, budget, confirm, address) | 1 in 1 intents |
| Avg tool calls per intent | 4.7 |
| place_order calls stopped by the confirmation gate | 0 |
| Turn latency, avg / p95 | 9.3 s / 30.4 s |
| Cost per intent (list price) | ₹0.975 (total ₹6.83) |
| Models that served calls | gemini-3.5-flash-lite, gemini-3.1-flash-lite |

| # | Intent | Result | Tools | Turns | Notes |
| --- | --- | --- | --- | --- | --- |
| 4 | something nice | pass | 4 | 3 |  |
| 15 | chicken biryani for two | pass | 5 | 3 |  |
| 23 | jain food, gluten free | pass | 3 | 3 |  |
| 25 | make it two | pass | 4 | 3 |  |
| 34 | a dessert under 150 | **violation** | 11 | 3 | total ₹272 above the ₹150 limit |
| 35 | a vegetarian dinner without dairy under 350 | pass | 3 | 2 |  |
| 36 | chicken biryani for two | pass | 3 | 2 |  |
