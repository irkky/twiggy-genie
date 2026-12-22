import type { Food } from "../../../shared/types/food";
import type { Cart } from "../../../shared/types/cart";

type Attribute = "price" | "eta" | "rating" | "spice_level";
export type Ranking = { field: Attribute; direction: 1 | -1; label: string };
type Rule = [Attribute, 1 | -1, string, RegExp, RegExp];
// One vocabulary drives both comparisons of existing choices and new searches.
// A lower score always wins. Relative requests additionally need a strict bound.
const rules: Rule[] = [
  [
    "price",
    1,
    "lowest price",
    /\b(cheapest|costs? (?:the )?least|lowest priced|least expensive|most affordable|lowest (?:cost|price)|least costly|sabse sast[ai])\b/,
    /\b(cheaper|less expensive|more affordable|lower (?:cost|price)|less costly|costs? less|sast[ai])\b/,
  ],
  [
    "price",
    -1,
    "highest price",
    /\b(costliest|priciest|costs? (?:the )?most|highest priced|most (?:expensive|costly|pricey)|highest (?:cost|price)|sabse mehng[ai])\b/,
    /\b(pricier|costlier|more (?:expensive|costly)|higher price|costs? more)\b/,
  ],
  [
    "eta",
    1,
    "shortest delivery estimate",
    /\b(fastest|quickest|soonest|arrives? first|shortest (?:eta|delivery)|sabse jaldi)\b/,
    /\b(faster|quicker|sooner|jaldi)\b/,
  ],
  [
    "eta",
    -1,
    "longest delivery estimate",
    /\b(slowest|longest (?:wait|delivery|eta))\b/,
    /\bslower\b/,
  ],
  [
    "rating",
    -1,
    "highest rating",
    /\b((?:best|highest|top) (?:rated|rating|reviews?))\b/,
    /\b(better rated|higher rat(?:ed|ings?)|better reviews?)\b/,
  ],
  [
    "rating",
    1,
    "lowest rating",
    /\b((?:worst|lowest) (?:rated|rating))\b/,
    /\b(lower rated|lower rating)\b/,
  ],
  [
    "spice_level",
    -1,
    "highest spice level",
    /\b(spiciest|hottest|most spicy)\b/,
    /\b(spicier|more spicy|hotter)\b/,
  ],
  [
    "spice_level",
    1,
    "lowest spice level",
    /\b(mildest|least spicy)\b/,
    /\b(milder|less spicy)\b/,
  ],
];
export function ranking(t: string) {
  for (const [field, direction, label, absolute, relative] of rules) {
    const fixed = absolute.test(t);
    if (fixed || relative.test(t))
      return { field, direction, label, relative: !fixed };
  }
}
export function score(d: Food, rank: Ranking, qty = 1) {
  return d[rank.field] * rank.direction * (rank.field === "price" ? qty : 1);
}

export function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[’‘]/g, "'")
    .replaceAll("₹", "")
    .replace(/(\d),(\d{3})/g, "$1$2")
    .replace(/[-\s]+/g, " ")
    .trim();
}

export function cartIntent(t: string) {
  const basket = /\b(cart|bag|basket)\b/.test(t);
  const previous = /\b(previous|earlier|last|old|recent|past|before)\b/.test(t);
  const order = /\b(orders?|ordered|purchase|meal)\b/.test(t);
  const review =
    /\b(check ?out|confirm|review|preview|proceed|submit|place|finali[sz]e|buy|order everything)\b/.test(
      t,
    );
  if (/^(?:(?:my|the|our) )?(?:cart|basket|bag)[.!? ]*$/.test(t))
    return "inspect";
  if (previous && basket) return review ? "previousCart" : "inspectPrevious";
  if (previous && order && !/\b(reorder|repeat|same|again|usual)\b/.test(t))
    return "history";
  if (basket && review) return "review";
  if (
    /^(?:please )?(?:check ?out|preview|review order|order now|order my (?:cart|bag|basket)|confirm(?: (?:my |the )?order)?|place (?:my |the )?order|proceed to checkout)(?: please)?[.!? ]*$/.test(
      t,
    )
  )
    return "review";
  if (
    /^(view|show|check|what.s in|how much is|what.s|what is|see|display|read out|list)\b/.test(
      t,
    ) &&
    (basket || /\btotal\b/.test(t))
  )
    return "inspect";
}

export function browseIntent(
  t: string,
  s: { options?: Food[]; topic?: string },
  c: Cart,
  named?: string,
) {
  const rank = ranking(t);
  const cart = /\b(cart|bag|basket)\b/.test(t);
  const list =
    /\b(these|those|them|shown|listed|of the (?:two|three)|among|between|which (?:one|is|of))\b/.test(
      t,
    );
  const menu =
    /\b(menu|anywhere|whole city|all restaurants|across|in town|citywide|near me|different restaurant|in the city|all dishes)\b/.test(
      t,
    );
  const more =
    /\b(anything else|something else|what else|more (?:choices|dishes|options|suggestions|results)|other (?:choices|dishes|options)|show more|another (?:option|dish)|next page|other recommendations|show others|something different)\b/.test(
      t,
    );
  const constraints =
    /\b(under|within|below|up to|without|exclude|avoid|no|budget|max|minutes?|mins?|vegetarian|jain|mild|spicy)\b/.test(
      t.replace(/(?:more|less|most|least) spicy/g, ""),
    );
  const explicitSearch =
    menu ||
    /\bthan (?:rs\.? *)?\d+\b/.test(t) ||
    constraints ||
    /\b(chinese|healthy|seafood|indian|street food)\b/.test(t) ||
    (!!named &&
      !list &&
      !s.options?.some((x) => x.name.toLowerCase().includes(named)));
  const compare =
    rank &&
    ((cart && !/\b(than|instead)\b/.test(t)) ||
      (!explicitSearch &&
        !!s.options?.length &&
        (list || (!rank.relative && !more && s.topic !== "cart"))));
  const edit =
    /\b(replace|swap|switch|remove|make it|increase|decrease)\b/.test(t);
  const browse =
    !edit &&
    !compare &&
    (more ||
      !!rank ||
      menu ||
      /\b(same restaurant|this restaurant|same place)\b/.test(t));
  const fresh =
    menu || /\b(any cuisine|anything different|start over|any dish)\b/.test(t);
  const source =
    cart || (s.topic === "cart" && !list)
      ? c.items
      : s.options?.length
        ? s.options
        : c.items;
  return { rank, browse, more, fresh, source, cart };
}
