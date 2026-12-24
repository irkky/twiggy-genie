import dishes from "../../data/original/dishes.json";
import restaurants from "../../data/original/restaurants.json";
import { food } from "../../src/shared/schemas/catalogue";
import { profileSchema } from "../../src/shared/schemas/profile";
import { search } from "../../src/backend/domain/catalogue/search";
import { allowed } from "../../src/shared/dietary";

// Independent relevance judgments. Run each query against all six city menus.
const cases: [string, RegExp][] = [
  ["golgappe", /pani puri/i],
  ["puchka", /pani puri/i],
  ["गोलगप्पे", /pani puri/i],
  ["masala dosai", /masala dosa/i],
  ["khichuri", /khichdi/i],
  ["wada pav", /vada pav/i],
  ["murgh makhani", /butter chicken/i],
  ["shrimp curry", /prawn curry/i],
  ["steamed rice cakes", /idli/i],
  ["chole bhatura", /chole bhature/i],
  ["creamy paneer", /paneer butter masala/i],
  ["crispy and tangy", /pani puri|bhel/i],
  ["birthday treat", /gulab jamun|brownie|rasmalai|custard/i],
  ["movie night snacks", /pav|dabeli|bhel|roll|brownie|chikki/i],
  ["rainy day", /khichdi|dal|paratha|curry|idli/i],
  ["chai ke saath", /vada|dabeli|bhel|chikki/i],
  ["कुछ मीठा", /gulab jamun|chikki|brownie|rasmalai|custard/i],
  ["brunch", /idli|dosa|vada|upma|paratha/i],
  ["lemon rice", /lemon rice/i],
  ["chicken biryani", /chicken biryani/i],
  ["paneer butter masala", /paneer butter masala/i],
  ["gulab jamun", /gulab jamun/i],
];
let literal = 0,
  hybrid = 0,
  available = 0,
  violations = 0,
  falseMatches = 0,
  total = 0;
for (const city of new Set(restaurants.map((r) => r.city))) {
  const p = profileSchema.parse({
    city,
    diet: "nonveg",
    budget: 500,
    allergens: ["peanut"],
  });
  const menu = restaurants
    .filter((r) => r.city === city)
    .flatMap((r) =>
      dishes
        .filter((d) => d.restaurant_id === r.id)
        .map((d) =>
          food.parse({
            ...d,
            restaurant: r.name,
            cuisine: r.cuisine,
            eta: d.prep_minutes,
            open: r.is_open,
          }),
        ),
    );
  const filters = { max_price: p.budget, exclude_allergens: p.allergens };
  const eligible = search(menu, filters, p);
  for (const [query, expected] of cases) {
    total++;
    const result = search(menu, { ...filters, query }, p);
    violations += Number(
      result.some((d) => !allowed(d, p) || !d.open || d.price > p.budget),
    );
    if (!eligible.some((d) => expected.test(d.name))) {
      if (result.length) falseMatches++;
      continue;
    }
    available++;
    const first = eligible.find((d) =>
      [d.name, d.cuisine, d.restaurant].some((field) =>
        query.split(" ").every((word) => field.toLowerCase().includes(word)),
      ),
    );
    literal += Number(expected.test(first?.name ?? ""));
    if (expected.test(result[0]?.name ?? "")) hybrid++;
    else console.log("Miss", city, query, result[0]?.name);
  }
}
console.log({ total, available, literal, hybrid, violations, falseMatches });
if (!available || violations || falseMatches || hybrid < 0.95 * available)
  process.exitCode = 1;
