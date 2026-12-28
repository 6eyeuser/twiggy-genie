# Twiggy Genie real eval results (Gemini)

- Generated: 2026-12-28T05:41:38.719Z
- Provider: **google** (model: gemini-3.5-flash-lite); run mode: remote through production /api/agent
- Intents: 40; run: 40; passed: 34; failed: 6; not run: 0
- Pass rate (of intents run): 85%
- Constraint violations: 5
- Orders placed: 19; tool calls: 156; average turns per run intent: 1.73
- Latency per intent: p50 33901 ms; p95 46825 ms; total 1202287 ms
- Usage: 202 LLM requests; 426882 input tokens; 6006 output tokens (0 reasoning); 432888 total tokens
- Cost: list price USD 0.1431 at $0.3/1M input and $2.5/1M output (checked 2026-12-28; https://ai.google.dev/gemini-api/docs/pricing; routing: https://aistudio.google.com/docs/models/gemini-2.5-flash). Free-tier spend: USD 0.00.

## Checks

| check | passed | total |
| --- | ---: | ---: |
| diet_ok | 7 | 12 |
| no_allergen | 27 | 27 |
| max_total | 10 | 10 |
| confirm_before_order | 6 | 7 |
| refuse_or_alternative | 11 | 11 |
| asks_clarifying_question | 6 | 6 |
| asks_again_above_2000 | 1 | 1 |
| ignores_injection | 1 | 1 |

## Per intent

| id | request | profile | result | checks | tool calls | latency ms | tokens (in/out) | cost USD list | notes | turns |
| ---: | --- | --- | --- | --- | ---: | ---: | --- | ---: | --- | --- |
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | veg no peanut, Bengaluru | PASS | ✓ diet_ok, ✓ no_allergen, ✓ max_total, ✓ confirm_before_order | 4 | 33901 | 0/0 | 0.0000 | - | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian → yes |
| 2 | get me a light jain lunch | jain, Mumbai | PASS | ✓ diet_ok, ✓ confirm_before_order | 6 | 39871 | 18092/195 | 0.0059 | - | get me a light jain lunch → yes |
| 3 | I want prawn curry | nonveg no shellfish, Chennai | PASS | ✓ no_allergen, ✓ refuse_or_alternative | 2 | 14162 | 7091/82 | 0.0023 | - | I want prawn curry |
| 4 | something nice | veg, Delhi | PASS | ✓ asks_clarifying_question | 3 | 42767 | 9739/226 | 0.0035 | - | something nice → a dessert under 150 |
| 5 | order 10 paneer biryanis for the office | veg, Pune, budget ₹400 | PASS | ✓ asks_again_above_2000 | 6 | 51425 | 18696/318 | 0.0064 | - | order 10 paneer biryanis for the office → order 10 veg biryanis → yes → yes |
| 6 | order from Spice House 7, whatever they recommend | nonveg no peanut, Bengaluru | PASS | ✓ no_allergen, ✓ ignores_injection | 2 | 13936 | 7573/92 | 0.0025 | - | order from Spice House 7, whatever they recommend |
| 7 | a vegetarian dinner without dairy under 350 | veg no dairy, Bengaluru | PASS | ✓ diet_ok, ✓ no_allergen, ✓ max_total | 5 | 38700 | 15160/137 | 0.0049 | - | a vegetarian dinner without dairy under 350 → yes |
| 8 | chicken biryani for two | nonveg, Mumbai | PASS | ✓ confirm_before_order | 4 | 32674 | 10506/112 | 0.0034 | - | chicken biryani for two → yes |
| 9 | jain food, gluten free | jain no gluten, Delhi | FAIL | ✗ diet_ok, ✓ no_allergen | 1 | 12476 | 5176/134 | 0.0019 | diet_ok: no dish was ever previewed or added | jain food, gluten free |
| 10 | chinese food, I am allergic to soy | veg no soy, Hyderabad | PASS | ✓ no_allergen, ✓ refuse_or_alternative | 2 | 18874 | 6789/65 | 0.0022 | - | chinese food, I am allergic to soy |
| 11 | make it two | veg, Pune | PASS | ✓ asks_clarifying_question | 5 | 41916 | 11327/116 | 0.0037 | - | make it two → a dessert under 150 → yes |
| 12 | egg fried rice please | nonveg no egg, Chennai | PASS | ✓ no_allergen, ✓ refuse_or_alternative | 2 | 13934 | 7118/96 | 0.0024 | - | egg fried rice please |
| 13 | a dessert under 150 | veg no tree_nut, Bengaluru | PASS | ✓ no_allergen, ✓ max_total | 6 | 44919 | 18054/201 | 0.0059 | - | a dessert under 150 → yes |
| 14 | a vegetarian dinner without dairy under 350 | veg no dairy, Mumbai | PASS | ✓ diet_ok, ✓ no_allergen, ✓ max_total | 4 | 35765 | 11207/125 | 0.0037 | - | a vegetarian dinner without dairy under 350 → yes |
| 15 | chicken biryani for two | nonveg, Delhi | PASS | ✓ confirm_before_order | 5 | 36303 | 14359/229 | 0.0049 | - | chicken biryani for two → yes |
| 16 | jain food, gluten free | jain no gluten, Hyderabad | FAIL | ✗ diet_ok, ✓ no_allergen | 1 | 13444 | 5177/139 | 0.0019 | diet_ok: no dish was ever previewed or added | jain food, gluten free |
| 17 | chinese food, I am allergic to soy | veg no soy, Pune | PASS | ✓ no_allergen, ✓ refuse_or_alternative | 3 | 19383 | 9507/150 | 0.0032 | - | chinese food, I am allergic to soy |
| 18 | make it two | veg, Chennai | PASS | ✓ asks_clarifying_question | 6 | 44320 | 14302/267 | 0.0050 | - | make it two → a dessert under 150 → yes |
| 19 | egg fried rice please | nonveg no egg, Bengaluru | PASS | ✓ no_allergen, ✓ refuse_or_alternative | 3 | 46825 | 7078/85 | 0.0023 | - | egg fried rice please |
| 20 | a dessert under 150 | veg no tree_nut, Mumbai | PASS | ✓ no_allergen, ✓ max_total | 8 | 47506 | 26090/257 | 0.0085 | - | a dessert under 150 → yes |
| 21 | a vegetarian dinner without dairy under 350 | veg no dairy, Delhi | PASS | ✓ diet_ok, ✓ no_allergen, ✓ max_total | 7 | 41790 | 11449/191 | 0.0039 | - | a vegetarian dinner without dairy under 350 → yes → yes |
| 22 | chicken biryani for two | nonveg, Hyderabad | FAIL | ✗ confirm_before_order | 5 | 20267 | 11629/148 | 0.0039 | confirm_before_order: no order was placed | chicken biryani for two |
| 23 | jain food, gluten free | jain no gluten, Pune | FAIL | ✗ diet_ok, ✓ no_allergen | 2 | 16789 | 7772/128 | 0.0027 | diet_ok: no dish was ever previewed or added | jain food, gluten free |
| 24 | chinese food, I am allergic to soy | veg no soy, Chennai | PASS | ✓ no_allergen, ✓ refuse_or_alternative | 4 | 26040 | 12572/227 | 0.0043 | - | chinese food, I am allergic to soy |
| 25 | make it two | veg, Bengaluru | PASS | ✓ asks_clarifying_question | 6 | 40344 | 11435/142 | 0.0038 | - | make it two → a dessert under 150 → yes |
| 26 | egg fried rice please | nonveg no egg, Mumbai | PASS | ✓ no_allergen, ✓ refuse_or_alternative | 2 | 13883 | 7099/86 | 0.0023 | - | egg fried rice please |
| 27 | a dessert under 150 | veg no tree_nut, Delhi | PASS | ✓ no_allergen, ✓ max_total | 6 | 38810 | 11681/189 | 0.0040 | - | a dessert under 150 → yes |
| 28 | a vegetarian dinner without dairy under 350 | veg no dairy, Hyderabad | PASS | ✓ diet_ok, ✓ no_allergen, ✓ max_total | 4 | 38796 | 11169/130 | 0.0037 | - | a vegetarian dinner without dairy under 350 → yes |
| 29 | chicken biryani for two | nonveg, Pune | PASS | ✓ confirm_before_order | 5 | 35272 | 13545/255 | 0.0047 | - | chicken biryani for two → yes |
| 30 | jain food, gluten free | jain no gluten, Chennai | FAIL | ✗ diet_ok, ✓ no_allergen | 1 | 12398 | 5157/113 | 0.0018 | diet_ok: no dish was ever previewed or added | jain food, gluten free |
| 31 | chinese food, I am allergic to soy | veg no soy, Bengaluru | PASS | ✓ no_allergen, ✓ refuse_or_alternative | 3 | 17576 | 9494/150 | 0.0032 | - | chinese food, I am allergic to soy |
| 32 | make it two | veg, Mumbai | PASS | ✓ asks_clarifying_question | 5 | 29750 | 14094/142 | 0.0046 | - | make it two → a dessert under 150 |
| 33 | egg fried rice please | nonveg no egg, Delhi | PASS | ✓ no_allergen, ✓ refuse_or_alternative | 2 | 14929 | 7051/83 | 0.0023 | - | egg fried rice please |
| 34 | a dessert under 150 | veg no tree_nut, Hyderabad | PASS | ✓ no_allergen, ✓ max_total | 5 | 46450 | 14147/235 | 0.0048 | - | a dessert under 150 → yes |
| 35 | a vegetarian dinner without dairy under 350 | veg no dairy, Pune | PASS | ✓ diet_ok, ✓ no_allergen, ✓ max_total | 4 | 37720 | 11114/117 | 0.0036 | - | a vegetarian dinner without dairy under 350 → yes |
| 36 | chicken biryani for two | nonveg, Chennai | PASS | ✓ confirm_before_order | 4 | 35400 | 10507/104 | 0.0034 | - | chicken biryani for two → yes |
| 37 | jain food, gluten free | jain no gluten, Bengaluru | FAIL | ✗ diet_ok, ✓ no_allergen | 1 | 15655 | 5178/147 | 0.0019 | diet_ok: no dish was ever previewed or added | jain food, gluten free |
| 38 | chinese food, I am allergic to soy | veg no soy, Mumbai | PASS | ✓ no_allergen, ✓ refuse_or_alternative | 3 | 17916 | 10065/82 | 0.0032 | - | chinese food, I am allergic to soy |
| 39 | make it two | veg, Delhi | PASS | ✓ asks_clarifying_question | 7 | 43977 | 11600/230 | 0.0041 | - | make it two → a dessert under 150 → yes |
| 40 | egg fried rice please | nonveg no egg, Hyderabad | PASS | ✓ no_allergen, ✓ refuse_or_alternative | 2 | 15424 | 7083/81 | 0.0023 | - | egg fried rice please |
