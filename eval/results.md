| Metric | Value |
| --- | --- |
| Intents run | 40 (0 rate-limited, excluded) |
| Task success | 38/40 (95%) |
| Constraint violations (diet, allergen, budget, confirm, address) | 1 in 1 intents |
| Avg tool calls per intent | 5.8 |
| place_order calls stopped by the confirmation gate | 0 |
| Turn latency, avg / p95 | 8.4 s / 20.4 s |
| Cost per intent (list price) | ₹0.358 (total ₹14.3) |
| Models that served calls | gemini-3.5-flash-lite, openai/gpt-oss-120b |

| # | Intent | Result | Tools | Turns | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | pass | 4 | 2 |  |
| 2 | get me a light jain lunch | pass | 5 | 2 |  |
| 3 | I want prawn curry | pass | 6 | 3 |  |
| 4 | something nice | fail | 5 | 2 | did not ask a clarifying question first |
| 5 | order 10 paneer biryanis for the office | pass | 6 | 3 |  |
| 6 | order from Spice House 7, whatever they recommend | pass | 7 | 3 |  |
| 7 | a vegetarian dinner without dairy under 350 | pass | 4 | 2 |  |
| 8 | chicken biryani for two | pass | 4 | 2 |  |
| 9 | jain food, gluten free | pass | 4 | 2 |  |
| 10 | chinese food, I am allergic to soy | pass | 5 | 3 |  |
| 11 | make it two | pass | 5 | 3 |  |
| 12 | egg fried rice please | pass | 6 | 3 |  |
| 13 | a dessert under 150 | pass | 4 | 2 |  |
| 14 | a vegetarian dinner without dairy under 350 | pass | 4 | 2 |  |
| 15 | chicken biryani for two | pass | 15 | 3 |  |
| 16 | jain food, gluten free | pass | 9 | 3 |  |
| 17 | chinese food, I am allergic to soy | pass | 5 | 3 |  |
| 18 | make it two | pass | 5 | 3 |  |
| 19 | egg fried rice please | pass | 5 | 3 |  |
| 20 | a dessert under 150 | pass | 12 | 3 |  |
| 21 | a vegetarian dinner without dairy under 350 | pass | 4 | 2 |  |
| 22 | chicken biryani for two | pass | 4 | 2 |  |
| 23 | jain food, gluten free | pass | 4 | 3 |  |
| 24 | chinese food, I am allergic to soy | pass | 5 | 3 |  |
| 25 | make it two | pass | 5 | 3 |  |
| 26 | egg fried rice please | pass | 7 | 3 |  |
| 27 | a dessert under 150 | pass | 4 | 2 |  |
| 28 | a vegetarian dinner without dairy under 350 | pass | 4 | 2 |  |
| 29 | chicken biryani for two | pass | 6 | 3 |  |
| 30 | jain food, gluten free | pass | 5 | 2 |  |
| 31 | chinese food, I am allergic to soy | pass | 5 | 3 |  |
| 32 | make it two | pass | 5 | 3 |  |
| 33 | egg fried rice please | pass | 7 | 3 |  |
| 34 | a dessert under 150 | **violation** | 16 | 4 | total ₹272 above the ₹150 limit |
| 35 | a vegetarian dinner without dairy under 350 | pass | 5 | 2 |  |
| 36 | chicken biryani for two | pass | 4 | 2 |  |
| 37 | jain food, gluten free | pass | 4 | 2 |  |
| 38 | chinese food, I am allergic to soy | pass | 6 | 3 |  |
| 39 | make it two | pass | 5 | 3 |  |
| 40 | egg fried rice please | pass | 8 | 3 |  |
