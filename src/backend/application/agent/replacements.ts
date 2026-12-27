import type { Cart } from "../../../shared/types/cart";
import type { Food } from "../../../shared/types/food";
import type { Message } from "../../../shared/types/message";
import type { Profile } from "../../../shared/types/profile";
import type { MCP, State } from "./agent-types";
import { clean, matches, type ReplacementRequest } from "./replacement-request";
import { unsupportedExclusion } from "../nlu/constraints";
import { cartKey } from "./cart-controls";
import { localize } from "./conversational-replies";
import { fits, preferences } from "./preferences";
import { freshness } from "./state";
import type { Language } from "./wording";

type Pending = NonNullable<State["replacement"]>;

export async function handleReplacement(
  request: ReplacementRequest,
  text: string,
  p: Profile,
  s: State,
  m: MCP,
  cart: Cart,
  lang: Language,
  say: (text: string, extra?: Partial<Message>) => Message,
  select: (dish: Food, quantity: number) => Promise<Message>,
): Promise<Message> {
  const tr = localize(lang);
  const previous = s.replacement;
  delete s.replacement;
  delete s.options;
  delete s.focus;
  delete s.browse;
  s.topic = "cart";
  const changed = () =>
    say(
      tr(
        "That choice is no longer current. Please ask for fresh replacements.",
        "विकल्प बदल गए हैं। फिर से विकल्प माँगें।",
        "Options badal gaye. Dobara poochho.",
      ),
      { phase: "clarify" },
    );
  if (request.kind === "cancel")
    return say(
      tr(
        "I kept your original cart.",
        "आपकी कार्ट नहीं बदली।",
        "Cart nahi badla.",
      ),
    );
  if (request.kind === "expired") return changed();
  const mine = cart.items.filter((d) => d.mine);
  const key = cartKey(cart);
  let task: Pending;
  if (request.kind === "search") {
    if (
      unsupportedExclusion(clean(text)) ||
      (request.quantity != null &&
        (request.quantity < 1 || request.quantity > 99))
    )
      return say(
        "Please check the quantity or exclusions. Your cart is unchanged.",
        { phase: "clarify" },
      );
    const sources = mine.filter(
      (d) => !request.source || matches(d.name, request.source),
    );
    if (!sources.length)
      return say(
        tr(
          "Which item in your cart should I replace?",
          "आपकी कार्ट में कौन सी डिश बदलनी है?",
          "Cart mein kaunsi dish badlun?",
        ),
        { phase: "clarify" },
      );
    preferences(clean(text), s);
    if (request.milder && s.filters) delete s.filters.min_spice;
    if (sources.length > 100)
      return say("Please name a specific cart item.", { phase: "clarify" });
    task = {
      cartKey: key,
      until: Date.now() + freshness,
      sources: sources.map((d) => d.id),
      choices: [],
      milder: request.milder,
      cheaper: request.cheaper,
      quantity: request.quantity,
    };
  } else {
    if (!previous || previous.until <= Date.now() || previous.cartKey !== key)
      return changed();
    task = previous;
  }
  if (task.sources.length > 1) {
    if (request.kind !== "pick" || !task.sources[request.index]) {
      s.replacement = task;
      const labels = task.sources
        .map((id, i) => i + 1 + ". " + mine.find((d) => d.id === id)?.name)
        .join(", ");
      return say(
        tr(
          "Which dish should I replace? ",
          "कौन सी डिश बदलनी है? ",
          "Kaunsi dish badlun? ",
        ) + labels,
        { phase: "swap-source" },
      );
    }
    task.sources = [task.sources[request.index]];
  }
  const original = mine.find((d) => d.id === task.sources[0]);
  if (!original) return changed();
  const qty = task.quantity ?? original.quantity;
  const room =
    Math.min(s.cap ?? p.budget, cart.budget) -
    cart.total +
    original.price * original.quantity;
  // Relative limits belong to this replacement, not to every other cart line.
  const eligible = (d: Food) =>
    d.open &&
    d.id !== original.id &&
    (!task.milder || d.spice_level < original.spice_level) &&
    (!task.cheaper || d.price < original.price) &&
    d.price * qty <= room &&
    fits(d, s, p) &&
    cart.items.every(
      (x) => x === original || x.restaurant_id === d.restaurant_id,
    );
  if (
    task.choices.length &&
    request.kind === "pick" &&
    task.choices[request.index]
  ) {
    const choice = task.choices[request.index];
    const fresh = (
      await m.call("get_menu", { restaurant_id: choice.restaurant_id })
    ).dishes.find((d) => d.id === choice.id);
    if (!fresh || fresh.price !== choice.price || !eligible(fresh))
      return changed();
    s.swap = original.id;
    try {
      return await select(fresh, qty);
    } finally {
      delete s.swap;
    }
  }
  if (!task.choices.length) {
    const local = await m.call("get_menu", {
      restaurant_id: original.restaurant_id,
    });
    let pool = local.dishes.filter(eligible);
    if (
      !pool.length &&
      cart.items.length === 1 &&
      room >= 0 &&
      (!task.milder || original.spice_level > 0)
    ) {
      const other = await m.call("search_restaurants", {
        ...s.filters,
        max_price: Math.floor(
          Math.min(
            room / qty,
            task.cheaper ? original.price - 1 : Infinity,
            s.unitCap ?? Infinity,
          ),
        ),
        max_spice: task.milder
          ? Math.min(original.spice_level - 1, s.filters?.max_spice ?? 5)
          : s.filters?.max_spice,
        limit: 500,
      });
      pool = other.dishes.filter(eligible);
    }
    const seen = new Set<string>();
    task.choices = pool
      .filter((d) => {
        const key = d.restaurant_id + "/" + d.name;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 3);
  }
  if (!task.choices.length)
    return say(
      tr(
        "I couldn't find a matching replacement within your limits. I kept the original item.",
        "आपकी शर्तों के अनुसार कोई विकल्प नहीं मिला। कार्ट नहीं बदली।",
        "Matching option nahi mila. Cart nahi badla.",
      ),
      { phase: "alternative" },
    );
  s.replacement = task;
  const question = tr(
    "Which dish should replace " + original.name + "? Your cart is unchanged.",
    original.name + " की जगह कौन सी डिश लें? कार्ट अभी नहीं बदली है।",
    original.name + " ki jagah kaunsi dish chahiye? Cart abhi nahi badla.",
  );
  return say(question, { phase: "swap-options", foods: task.choices });
}
