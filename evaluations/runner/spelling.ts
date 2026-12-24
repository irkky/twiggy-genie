import { familyName } from "../../src/shared/recommendations";
import dishes from "../../data/original/dishes.json";
import restaurants from "../../data/original/restaurants.json";
import { food } from "../../src/shared/schemas/catalogue";
import { profileSchema } from "../../src/shared/schemas/profile";
import { search } from "../../src/backend/domain/catalogue/search";
import { allowed } from "../../src/shared/dietary";

// Separate from the fixed literal/semantic benchmark. Compare noisy queries
// with their intended names in the same eligible city menus.
const noisy = [
  ["panir", "paneer"],
  ["biryni", "biryani"],
  ["dossaa", "dosa"],
  ["pnaeer", "paneer"],
  ["masla dossa", "masala dosa"],
  ["paani poori", "pani puri"],
  ["kadhai panir", "kadai paneer"],
  ["chilly panir", "chilli paneer"],
  ["gulab jamoon", "gulab jamun"],
  ["buter chiken", "butter chicken"],
  ["biryaanee", "biryani"],
  ["chiken biryani", "chicken biryani"],
  ["paneer buttr masla", "paneer butter masala"],
  ["rasmali", "rasmalai"],
  ["chole bhatoore", "chole bhature"],
  ["idlee", "idli"],
];
const negatives = [
  "menu",
  "chat",
  "nice",
  "dish",
  "sushi",
  "paneer sushi",
  "D9999",
  "rice pudding",
  "chicken soup",
];
let exact = 0,
  families = 0,
  swapped = 0,
  attempts = 0,
  eligible = 0,
  correct = 0,
  unavailable = 0,
  falseMatches = 0,
  violations = 0;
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
            open: r.is_open,
            eta: d.prep_minutes,
          }),
        ),
    );
  const lookup = (query: string) =>
    search(menu, { query, max_price: p.budget }, p);
  // Exercise each eligible family with a deterministic adjacent-letter swap
  // inside each long word, independent of the curated examples.
  const names = new Set(
    menu
      .filter((d) => d.open && allowed(d, p) && d.price <= p.budget)
      .map(familyName),
  );
  for (const name of names) {
    const top = (query: string) => {
      const first = lookup(query)[0];
      return first && familyName(first) === name;
    };
    families++;
    if (top(name)) exact++;
    for (const word of name.matchAll(/[a-z]{5,}/gi)) {
      const i = word.index + 1;
      if (name[i] === name[i + 1]) continue;
      const altered =
        name.slice(0, i) + name[i + 1] + name[i] + name.slice(i + 2);
      attempts++;
      if (top(altered)) swapped++;
      else console.log("Miss", city, altered);
    }
  }
  for (const [query, target] of noisy) {
    const matches = lookup(query);
    const valid = menu.filter(
      (d) =>
        d.open &&
        allowed(d, p) &&
        d.price <= p.budget &&
        d.name.toLowerCase().includes(target),
    );
    if (matches.some((d) => !valid.includes(d))) violations++;
    if (!valid.length) {
      unavailable++;
      continue;
    }
    eligible++;
    if (valid.includes(matches[0])) correct++;
    else console.log("Miss", city, query);
  }
  for (const query of negatives)
    if (lookup(query).length) {
      falseMatches++;
      console.log("Unexpected", city, query);
    }
}
console.log({
  exact,
  families,
  swapped,
  attempts,
  eligible,
  correct,
  unavailable,
  falseMatches,
  violations,
});
if (
  !eligible ||
  exact !== families ||
  !attempts ||
  swapped / attempts < 0.95 ||
  violations ||
  falseMatches ||
  correct / eligible < 0.95
)
  process.exitCode = 1;
