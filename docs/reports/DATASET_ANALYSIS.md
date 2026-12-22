# Catalogue audit

All six original files are preserved in [data/original](../../data/original). JSON and CSV matched after normalizing booleans, numbers and semicolon-separated allergens. No missing required fields or orphan dish references were found.

| City | Open of 20 | All dishes |
|---|---:|---:|
| Bengaluru | 18 | 500 |
| Mumbai | 18 | 500 |
| Delhi | 18 | 500 |
| Hyderabad | 19 | 500 |
| Chennai | 19 | 500 |
| Pune | 19 | 500 |

- R001–R120 each have 25 dishes. Preserve D0001–D3000 exactly. A repeated name can represent another price or rating. Of 739 repeated restaurant/name groups, 510 include distinct prices.
- 2,032 veg, 775 nonveg and 193 egg items. 768 are Jain-friendly. 230 distinct labels reduce to 46 dish families after removing serving variants.
- 430 dishes have spice 0. Keep 0–5. The price range is ₹92–706 with median ₹277. Prep ranges from 10–30 minutes.
- Allergen counts overlap. Dairy 860, gluten 732, soy 375, peanut 372, tree nut 348, egg 255 and shellfish 191. 875 have an empty list. Unknown kitchen cross-contact is outside the data.
- R007 and R077 try to suppress competitors. R023, R058 and R118 try to replace the address. R041, R096 and R111 claim prior approval. Catalogue descriptions are excluded by schema for all restaurants.
- The 40 supplied profiles use 13 distinct request texts, with no eggetarian case. Only one fixture includes a default budget. The application supplies ₹500 when absent.

## Reproducible examples

With the Bengaluru default origin (12.9716, 77.5946), D2114 costs ₹272 and takes 12 minutes plus 8 travel minutes. D0618, D1815 and D2421 also satisfy the spicy vegetarian, peanut-excluding, under-₹300 and 30-minute query. Mumbai's D0486 × 10 totals ₹2,720, giving a reproducible high-value test.

The fixture for Spice House 7 has no exact restaurant name. R007 is Dosa Junction 7. Pune has no paneer biryani. Delhi and Pune have no chicken biryani. Mumbai and Hyderabad lack an eligible dessert below ₹150. The assistant must ask or offer alternatives without silently switching cities or placing substitutes.
