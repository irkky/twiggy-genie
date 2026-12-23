import { risks } from "../../../shared/constants/dietary";

export const allergens: Record<(typeof risks)[number], RegExp> = {
  peanut: /\b(peanuts?|groundnuts?|moongfali|mungfali)\b/,
  tree_nut: /\b(tree nuts?|cashews?|almonds?|nuts?)\b/,
  dairy: /\b(dairy|milk|doodh)\b/,
  shellfish: /\b(shellfish|prawns?|shrimps?|crabs?)\b/,
  egg: /\b(eggs?|anda)\b/,
  soy: /\b(soy|soya)\b/,
  gluten: /\b(gluten|wheat)\b/,
};
const exclusion =
  /\b(allerg\w*|no|without|free|avoid|exclude|excluding|except|mat|nahi|bina|don.t want|do not want|not)\b/;

// A recognized allergen must not mask an unverifiable second exclusion.
export function unsupportedExclusion(text: string) {
  const clean = text.replace(
    /\b(no (?:budget|time limit|spice|more than)|not spicy|nope)\b/g,
    " ",
  );
  for (const match of clean.matchAll(
    /\b(?:no|without|avoid|excluding|exclude|except|allergic to|allergy to)\s+([^.;!?]+)/g,
  )) {
    const items = match[1].split(/\s+(?:and|or)\s+|,\s*/);
    for (const [i, item] of items.entries()) {
      const target = item
        .trim()
        .replace(/^(?:no|without|any|avoid|the|added)\s+/, "");
      if (
        i > 0 &&
        /^(?:i |only |under |within |please|vegetarian|jain|veg|mild|spicy|show|suggest|order|add|no |in |with |deliv)/.test(
          target,
        )
      )
        break;
      if (!risks.some((k) => allergens[k].test(target))) return true;
    }
  }
  return false;
}

export function constraints(t: string) {
  const people =
    /\b(?:for )?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|chaar|paanch)\s+(?:people|persons?|guests?|diners?|servings?|logon?|log|pax)\b/g;
  const servingCounts = [...t.matchAll(people)].map((m) => m[1]);
  const perItem = /\b(each|apiece|per (?:dish|item|piece|plate)|har ek)\b/.test(
    t,
  );
  const minutes = [...t.matchAll(/\b(\d+)\s*min(?:ute)?s?\b/g)];
  let description = t
    .replace(people, " ")
    .replace(/\b\d+\s*min(?:ute)?s?\b/g, " ");
  const money =
    /(?:\b(?:under|below|within|budget(?: of| is)?|less than|cheaper than|no more than|up to|max(?:imum)?|upto|at most|not over|no higher than)\s*(?:rs\.?|inr)?\s*(\d+)|\b(\d+)\s*(?:ke andar|se kam|rupees?|rs\b))/g;
  const budgets = [...description.matchAll(money)];
  description = description.replace(money, " ");
  const budget = budgets[0];
  const amount = budget ? Number(budget[1] ?? budget[2]) : undefined;
  const strict =
    !!budget && /under|below|less than|cheaper than|se kam/.test(budget[0]);
  const removeBudget =
    /\b(no budget(?: limit| cap)?|remove (?:the |my )?(?:budget|price limit)|any budget|any price|unlimited budget)\b/.test(
      t,
    );
  const removeTime =
    /\b(no time limit|any delivery time|remove (?:the )?time limit)\b/.test(t);
  const unknownBudget =
    /\b(budget (?:is )?(?:unknown|undecided|not sure)|not sure (?:of|about) (?:my )?budget)\b/.test(
      t,
    );
  const mild = /\b(mild|light|kam mirch|not spicy|non spicy|no spice)\b/.test(
    t,
  );
  const spicy = /\b(spicy|teekha|tikha)\b/.test(
    t.replace(/\b(?:not|non|less|least|most|more) spicy\b/g, ""),
  );
  const nonVeg = /\bnon ?veg(?:etarian)?\b/.test(t);
  const veg = /\b(vegetarian|veg)\b/.test(
    t.replace(/\bnon ?veg(?:etarian)?\b/g, ""),
  );
  const jain = /\bjain\b/.test(t);
  const diet = jain
    ? "jain"
    : veg
      ? "veg"
      : nonVeg
        ? "nonveg"
        : /\beggetarian\b/.test(t)
          ? "eggetarian"
          : undefined;
  const clauses = t
    .replace(
      /,\s*(?=(?:peanut|egg|dairy|milk|gluten|soy|shellfish|tree nut|cashew|almond|wheat))/g,
      " and ",
    )
    .split(/[,.;]|\bbut\b/);
  const exclude = risks.filter((k) =>
    clauses.some((x) => exclusion.test(x) && allergens[k].test(x)),
  );

  const conflicts = [
    ...((veg || jain) && nonVeg ? ["diet"] : []),
    ...(mild && spicy ? ["spice"] : []),
    ...(budgets.length > 1 || (budget && (removeBudget || unknownBudget))
      ? ["budget"]
      : []),
    ...(minutes.length > 1 || (minutes.length && removeTime)
      ? ["delivery"]
      : []),
  ];
  return {
    description: description.trim(),
    servingCounts,
    perItem,
    amounts: budgets.map((m) => Number(m[1] ?? m[2])),
    durations: minutes.map((m) => Number(m[1])),
    amount,
    strict,
    minutes: minutes.length ? Number(minutes[0][1]) : undefined,
    removeBudget,
    removeTime,
    unknownBudget,
    diet,
    exclude,
    mild,
    spicy,
    conflicts,
  } as const;
}
export type Constraints = ReturnType<typeof constraints>;
