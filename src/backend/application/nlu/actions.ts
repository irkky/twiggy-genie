export const names =
  /\b(mysore masala dosa|masala dosa|dosa|chicken biryani|paneer biryani|egg biryani|mutton biryani|veg dum biryani|biryani|kadai paneer|chilli paneer|paneer butter masala|paneer|chicken kathi roll|egg fried rice|fried rice|prawn curry|butter chicken|chicken|idli|chole bhature|naan|pizza|roll|burger|samosa|pasta|paratha|bhel puri|dal makhani|pani puri|pav bhaji|vada pav|salad|gulab jamun|chocolate brownie|brownie|rasmalai|lemon rice|jeera rice|khichdi|noodles|manchurian|fish|crab|peanut chikki|upma|thali|rice|coffee|desserts?|sweet)\b/;
const numbers: Record<string, number> = {
  zero: 0,
  one: 1,
  ek: 1,
  two: 2,
  three: 3,
  teen: 3,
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
      /\b(\d+|zero|one|two|three|four|five|six|seven|eight|nine|ten|ek|teen)\b(?!\s*(?:min|rupee|rs))/,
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
