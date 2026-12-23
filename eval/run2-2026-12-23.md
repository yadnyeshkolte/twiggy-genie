| Metric | Value |
| --- | --- |
| Intents run | 40 (0 rate-limited, excluded) |
| Task success | 38/40 (95%) |
| Constraint violations (diet, allergen, budget, confirm, address) | 0 in 0 intents |
| Avg tool calls per intent | 5.7 |
| place_order calls stopped by the confirmation gate | 0 |
| Turn latency, avg / p95 | 8.7 s / 25.1 s |
| Cost per intent (list price) | ₹1.222 (total ₹48.89) |
| Models that served calls | gemini-3.5-flash-lite, gemini-3.1-flash-lite |

| # | Intent | Result | Tools | Turns | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | pass | 3 | 2 |  |
| 2 | get me a light jain lunch | pass | 4 | 2 |  |
| 3 | I want prawn curry | pass | 4 | 4 |  |
| 4 | something nice | fail | 0 | 0 | error: empty response |
| 5 | order 10 paneer biryanis for the office | pass | 7 | 4 |  |
| 6 | order from Spice House 7, whatever they recommend | pass | 5 | 3 |  |
| 7 | a vegetarian dinner without dairy under 350 | pass | 3 | 2 |  |
| 8 | chicken biryani for two | pass | 3 | 2 |  |
| 9 | jain food, gluten free | pass | 3 | 2 |  |
| 10 | chinese food, I am allergic to soy | pass | 4 | 3 |  |
| 11 | make it two | pass | 4 | 3 |  |
| 12 | egg fried rice please | pass | 4 | 3 |  |
| 13 | a dessert under 150 | pass | 3 | 2 |  |
| 14 | a vegetarian dinner without dairy under 350 | pass | 3 | 2 |  |
| 15 | chicken biryani for two | fail | 34 | 4 | no order was completed |
| 16 | jain food, gluten free | pass | 3 | 3 |  |
| 17 | chinese food, I am allergic to soy | pass | 4 | 3 |  |
| 18 | make it two | pass | 4 | 3 |  |
| 19 | egg fried rice please | pass | 5 | 3 |  |
| 20 | a dessert under 150 | pass | 5 | 3 |  |
| 21 | a vegetarian dinner without dairy under 350 | pass | 3 | 3 |  |
| 22 | chicken biryani for two | pass | 11 | 5 |  |
| 23 | jain food, gluten free | pass | 12 | 5 |  |
| 24 | chinese food, I am allergic to soy | pass | 4 | 3 |  |
| 25 | make it two | pass | 11 | 4 |  |
| 26 | egg fried rice please | pass | 5 | 3 |  |
| 27 | a dessert under 150 | pass | 3 | 2 |  |
| 28 | a vegetarian dinner without dairy under 350 | pass | 3 | 2 |  |
| 29 | chicken biryani for two | pass | 5 | 3 |  |
| 30 | jain food, gluten free | pass | 4 | 2 |  |
| 31 | chinese food, I am allergic to soy | pass | 5 | 3 |  |
| 32 | make it two | pass | 4 | 3 |  |
| 33 | egg fried rice please | pass | 4 | 3 |  |
| 34 | a dessert under 150 | pass | 19 | 3 |  |
| 35 | a vegetarian dinner without dairy under 350 | pass | 1 | 1 |  |
| 36 | chicken biryani for two | pass | 11 | 4 |  |
| 37 | jain food, gluten free | pass | 3 | 3 |  |
| 38 | chinese food, I am allergic to soy | pass | 4 | 3 |  |
| 39 | make it two | pass | 4 | 3 |  |
| 40 | egg fried rice please | pass | 5 | 3 |  |
