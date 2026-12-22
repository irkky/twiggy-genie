import type { Cart } from "../../../shared/types/cart";
import type { Profile } from "../../../shared/types/profile";
import type { Message } from "../../../shared/types/message";
import type { Filters } from "../../../shared/types/food";
import type { State, MCP } from "./agent-types";
import { fits } from "./preferences";
export const names =
  /\b(mysore masala dosa|masala dosa|dosa|chicken biryani|paneer biryani|egg biryani|mutton biryani|veg dum biryani|biryani|kadai paneer|chilli paneer|paneer butter masala|paneer|chicken kathi roll|egg fried rice|fried rice|prawn curry|butter chicken|chicken|idli|chole bhature|naan|pizza|burger|samosa|pasta|paratha|bhel puri|dal makhani|pani puri|pav bhaji|vada pav|salad|gulab jamun|chocolate brownie|brownie|rasmalai|lemon rice|jeera rice|khichdi|noodles|manchurian|fish|crab|peanut chikki|upma|thali|rice|coffee|desserts?|sweet)\b/;
const numbers: Record<string, number> = {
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
    .replace(/\bfrom [^,.!?]+/g, "")
    .replace(/\b(first|second|third|1st|2nd|3rd|this) one\b/g, "$1")
    .match(
      /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|teen)\b(?!\s*(?:min|rupee|rs))/,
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
    count: (current: number) =>
      double
        ? current * 2
        : delta
          ? current + (/decrease|fewer|less/.test(t) ? -1 : 1) * (quantity ?? 1)
          : quantity,
  };
}

// A reply to an ambiguous edit applies only to the same cart revision.
export function resolveEdit(
  clarification: State["edit"],
  c: Cart,
  t: string,
  named?: string,
  index?: number,
) {
  const candidates =
    clarification && clarification.version === c.version
      ? clarification.ids
      : [];
  const selected = index != null ? candidates[index] : undefined;
  const matches = named
    ? c.items.filter(
        (x) =>
          candidates.includes(x.id) &&
          x.mine &&
          x.name.toLowerCase().includes(named),
      )
    : [];
  const resume =
    clarification &&
    (selected ||
      (matches.length === 1 &&
        !/\b(add|order|remove|replace|swap|change|show)\b/.test(t) &&
        matches[0].id));
  return resume || undefined;
}

type EditContext = {
  p: Profile;
  s: State;
  m: MCP;
  c: Cart;
  request: string;
  action: ReturnType<typeof followUp>;
  resume?: string;
  say: (text: string, extra?: Partial<Message>) => Message;
  preview: () => Promise<Message>;
};
export async function editCart({
  p,
  s,
  m,
  c,
  request,
  action,
  resume,
  say,
  preview,
}: EditContext): Promise<Message | { quantity: number; filters: Filters }> {
  const quantity = action.quantity;
  const f = s.filters ?? {};
  const mine = c.items.filter((x) => x.mine);
  const source = action.source.match(names)?.[1];
  if (
    action.swap &&
    action.target &&
    !source &&
    action.source
      .replace(
        /\b(?:please|can|you|swap|switch|replace|change|the|my|this|that|it|one|dish|item|order|make|less|spicy|something|milder|hata|kuch|aur|do|isko)\b/g,
        "",
      )
      .match(/[a-z]/)
  )
    return say(
      "I couldn’t identify that item in your cart. Which dish should I replace?",
      { phase: "clarify" },
    );
  const matches = source
    ? mine.filter((x) => x.name.toLowerCase().includes(source))
    : mine;
  const d = resume
    ? mine.find((x) => x.id === resume)
    : matches.length === 1
      ? matches[0]
      : !source
        ? mine.find((x) => x.id === s.ref)
        : undefined;
  s.options = undefined;
  if (!d) {
    if (!mine.length)
      return say("Your cart is empty. Which dish would you like?", {
        phase: "clarify",
      });
    const choices = matches.length ? matches : mine;
    s.edit = { request, ids: choices.map((x) => x.id), version: c.version };
    return say(
      "Which dish should I change? " +
        choices.map((x) => x.name).join(", ") +
        ".",
      { phase: "clarify" },
    );
  }
  if (/remove|hata/.test(request) && !/replace|swap|kuch aur/.test(request)) {
    const { cart } = await m.call("remove_from_cart", { dish_id: d.id });
    return say("Removed " + d.name + ".", { preview: cart });
  }
  if (!action.swap) {
    const count = action.count(d.quantity);
    if (count == null || count > 99)
      return say("How many of " + d.name + " would you like, from 1 to 99?", {
        phase: "clarify",
      });
    if (count <= 0)
      return say(
        "That would leave no servings. Say “remove it” to take it out of your cart.",
        { phase: "clarify" },
      );
    if (!fits(d, s, p))
      return say(
        "That dish no longer matches your preferences. What would you like instead?",
        { phase: "clarify" },
      );
    const total = c.total + (count - d.quantity) * d.price;
    if (s.cap != null && total > s.cap)
      return say(
        count +
          " × " +
          d.name +
          " would bring your total to ₹" +
          total +
          " and exceed your ₹" +
          s.cap +
          " limit. Your cart is unchanged.",
      );
    await m.call("update_cart_item", { dish_id: d.id, quantity: count });
    s.ref = d.id;
    return preview();
  }
  const milder = /less spicy|milder/.test(request);
  const target = action.target?.trim().replace(/[.!?]+$/, "");
  if (!target && !milder && !/kuch aur/.test(request)) {
    s.ref = d.id;
    s.swap = d.id;
    s.options = undefined;
    s.qty = d.quantity;
    return say("What would you like instead of " + d.name + "?", {
      phase: "clarify",
    });
  }
  s.swap = d.id;
  return {
    quantity: quantity ?? d.quantity,
    filters: {
      ...f,
      restaurant_id: c.items.length > 1 ? d.restaurant_id : undefined,
      min_spice: milder ? undefined : f.min_spice,
      max_spice: milder
        ? Math.min(d.spice_level - 1, f.max_spice ?? 5)
        : f.max_spice,
      query: target?.match(names)?.[1] ?? target,
    },
  };
}
