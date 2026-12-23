export const dishTerms = [
  "hyderabadi chicken biryani",
  "grilled chicken bowl",
  "paneer butter masala",
  "schezwan fried rice",
  "chicken kathi roll",
  "mysore masala dosa",
  "paneer tikka salad",
  "chettinad chicken",
  "chocolate brownie",
  "veg hakka noodles",
  "kung pao chicken",
  "chicken biryani",
  "veg dum biryani",
  "butter chicken",
  "egg fried rice",
  "millet khichdi",
  "mutton biryani",
  "paneer biryani",
  "veg manchurian",
  "chilli paneer",
  "chole bhature",
  "fruit custard",
  "peanut chikki",
  "sprouts chaat",
  "aloo paratha",
  "kadai paneer",
  "quinoa salad",
  "cold coffee",
  "dal makhani",
  "egg biryani",
  "gulab jamun",
  "idli sambar",
  "masala dosa",
  "prawn curry",
  "fried rice",
  "jeera rice",
  "lemon rice",
  "manchurian",
  "rogan josh",
  "bhel puri",
  "dessert",
  "desserts",
  "medu vada",
  "pani puri",
  "pav bhaji",
  "rava upma",
  "veg thali",
  "fish fry",
  "rasmalai",
  "vada pav",
  "biryani",
  "brownie",
  "chicken",
  "khichdi",
  "noodles",
  "paratha",
  "burger",
  "coffee",
  "dabeli",
  "paneer",
  "samosa",
  "pasta",
  "pizza",
  "salad",
  "sweet",
  "thali",
  "crab",
  "dosa",
  "fish",
  "idli",
  "naan",
  "rice",
  "roll",
  "upma",
];
export const names = new RegExp("\\b(" + dishTerms.join("|") + ")\\b");
export const numbers: Record<string, number> = {
  zero: 0,
  one: 1,
  ek: 1,
  two: 2,
  three: 3,
  teen: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};
export function followUp(t: string) {
  const raw = t
    .replace(/\b(?:option|number|choice)\s*#?[123]\b/g, "")
    .replace(/\bfrom [^,.!?]+/g, "")
    .replace(
      /\b(first|second|third|1st|2nd|3rd|(?<!make )(?:this|that)|which|cheapest|costliest|fastest|expensive|priciest|spiciest|mildest|quickest) one\b/g,
      "$1",
    )
    .match(
      /\b(\d+|zero|one|two|three|four|five|six|seven|eight|nine|ten|ek|teen|char|chaar|paanch)\b(?!\s*(?:min|rupee|rs))/,
    )?.[1];
  const quantity = raw
    ? (numbers[raw] ?? Number(raw))
    : /\bdo (kar do|plate)\b/.test(t)
      ? 2
      : undefined;
  const delta =
    /\b(increase|decrease|more|fewer|less|another)\b/.test(t) &&
    !/less spicy|less than|more spicy|more options|more dishes|more like|more ideas/.test(
      t,
    ) &&
    !/\bto \d/.test(t) &&
    !/\bto (one|two|three|four|five|six|seven|eight|nine|ten)\b/.test(t) &&
    (/increase|decrease/.test(t) ||
      /^(?:add |give me )?(?:another|(?:\w+ )?(?:more|less|fewer))(?: please)?[.! ]*$/.test(
        t,
      ));
  const double = /\bdouble (it|that|the quantity)\b/.test(t);
  const edit =
    /^(?:just )?(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)(?: please)?[.! ]*$/.test(
      t,
    ) ||
    double ||
    delta ||
    /\b(make (it|that)|isko|quantity|qty|swap|replace|remove|hata|less spicy|milder|increase|decrease|instead|switch|change)\b/.test(
      t,
    );
  const swap =
    /\b(swap|replace|switch|instead|less spicy|milder|kuch aur)\b/.test(t) ||
    (/\bchange\b/.test(t) && quantity == null);
  const [source, target] = t.split(/\s+(?:with|for|to)\s+/);
  const instead = t.split(/\s+instead(?: of\s+)?/);
  return {
    quantity,
    edit,
    swap,
    source: instead.length > 1 ? instead[1] : source,
    target: instead.length > 1 ? instead[0] : target,
    double,
    delta: delta ? (/decrease|fewer|less/.test(t) ? -1 : 1) : 0,
  };
}
export function quantityChange(action: ReturnType<typeof followUp>) {
  const { quantity, delta, double } = action;
  return {
    ...action,
    count: (current: number) =>
      double
        ? current * 2
        : delta
          ? current + delta * (quantity ?? 1)
          : quantity,
  };
}
