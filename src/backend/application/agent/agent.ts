import type { Profile } from "../../../shared/types/profile";
import type { Message } from "../../../shared/types/message";
import type { Filters, Food } from "../../../shared/types/food";
import { check } from "../../domain/problem";
import { allowed } from "../../domain/policies/dietary-policy";
import { cartActions } from "./cart-actions";
import type { State, MCP } from "./agent-types";
import type { Intent, Send } from "../../infrastructure/ai/groq-interpreter";
const yes =
  /^(yes|yes please|yes place it|place order|confirm|confirm order|go ahead|haan|ha|han|हाँ|kar do|pakka)[.! ]*$/i;
const intolerances: Record<string, RegExp> = {
  peanut: /peanut|moongfali/,
  tree_nut: /tree nut|cashew|almond/,
  dairy: /dairy|milk|doodh/,
  shellfish: /shellfish|prawn|shrimp|crab/,
  egg: /\beggs?\b|anda/,
  soy: /\bsoy(a)?\b/,
  gluten: /gluten|wheat/,
};
const names =
  /\b(mysore masala dosa|masala dosa|dosa|chicken biryani|paneer biryani|egg biryani|mutton biryani|veg dum biryani|biryani|kadai paneer|chilli paneer|paneer butter masala|paneer|chicken kathi roll|egg fried rice|fried rice|prawn curry|butter chicken|chicken|idli|chole bhature|naan|pizza|burger|samosa|pasta|paratha|bhel puri|dal makhani|pani puri|pav bhaji|vada pav|salad|gulab jamun|chocolate brownie|brownie|rasmalai|lemon rice|jeera rice|khichdi|noodles|manchurian|fish|crab|peanut chikki|upma|thali|rice|coffee|desserts?|sweet)\b/;
const hinglish =
  /\b(bhai|dikhao|chahiye|kuch|mera|mujhe|kaha|kar do|andar|haan|hata|khaana)\b/;
// Only skip interpretation when the local parser understands the whole request.
// Keep unfamiliar dish names and cuisines available to the interpreter.
function isPreferenceSearch(text: string) {
  if (!/\b(spicy|mild|light|vegetarian|veg|jain)\b/.test(text)) return false;
  const remaining = text
    .replace(
      /\b(?:no|without|avoid) (?:peanuts?|dairy|gluten|soy|eggs?|tree nuts?)\b/g,
      " ",
    )
    .replace(
      /\b(?:order|get|me|i|am|want|find|show|suggest|recommend|please|something|anything|food|meal|dish|a|an|that|arrives?|in|within|and|spicy|mild|light|vegetarian|veg|jain)\b/g,
      " ",
    );
  return /^[\s,.!?]*$/.test(remaining);
}

function distinct(list: Food[]) {
  const seen = new Set<string>();
  return list
    .filter((d) => {
      const k =
        d.restaurant_id +
        d.name.replace(/ \((Combo|Special|Regular|Large)\)$/, "");
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 3);
}
export async function respond(
  text: string,
  p: Profile,
  s: State,
  m: MCP,
  send: Send,
  interpret?: (text: string, send: Send) => Promise<Intent>,
): Promise<Message> {
  const t = text
    .toLowerCase()
    .trim()
    .replaceAll("₹", "")
    .replaceAll(/(\d),(\d{3})/g, "$1$2");
  let mode = "Local";
  const say = (text: string, extra: Partial<Message> = {}): Message => ({
    role: "assistant",
    text,
    mode,
    ...extra,
  });
  const hi = hinglish.test(t);
  const { cart, preview, select } = cartActions(p, s, m, hi, say);
  if (/^(no|nope|stop|cancel|nahi|nahin|नहीं)[.! ]*$/.test(t)) {
    s.pending = undefined;
    s.options = undefined;
    s.swap = undefined;
    return say("Okay, I haven’t placed anything. Your cart is unchanged.");
  }
  if (yes.test(t) && s.pending) {
    const r = await m.call("place_order", {
      confirmation_id: s.pending,
      accept_budget: true,
      confirm_high_value: !!s.second,
    });
    if (r.requires_second_confirmation) {
      s.second = true;
      const c = await cart();
      return say(
        "This order is above ₹2,000. Please confirm again to spend ₹" +
          c.total +
          ".",
        { preview: c, phase: "again" },
      );
    }
    Object.keys(s).forEach((k) => delete s[k as keyof State]);
    return say("Order placed! I’ll keep you updated here.", { order: r.order });
  }
  s.pending = undefined;
  s.second = false;
  if (
    /track|status|where is|kaha|cancel (my |the )?order|order cancel/.test(t)
  ) {
    const o = (await m.call("get_order_history")).orders[0];
    if (!o) return say("You have no orders to track yet.");
    const cancel = t.includes("cancel");
    const { order } = await m.call(cancel ? "cancel_order" : "track_order", {
      order_id: o.order_id,
    });
    return say(
      cancel
        ? "Order cancelled."
        : "Your latest order is " +
            order.status.toLowerCase().replaceAll("_", " ") +
            ".",
      { order },
    );
  }
  if (/clear (my |the )?cart|empty (my )?cart/.test(t)) {
    await m.call("clear_cart");
    Object.keys(s).forEach((k) => delete s[k as keyof State]);
    return say("Your cart is empty.");
  }
  if (/^(view|show|check|what.s in) (my |the )?(cart|bag)/.test(t))
    return say("Here’s your cart.", { preview: await cart() });
  if (
    /^(checkout|check out|preview|review order|order now|order my cart)/.test(t)
  )
    return preview();
  const quantity =
    Number(
      t.match(
        /(?:make (?:it|that)|qty|quantity|order|add|get me|^)\s*(\d{1,2})\b(?!\s*(?:min|rupee|rs))/,
      )?.[1],
    ) ||
    (/\b(two|do kar do|do plate)\b/.test(t)
      ? 2
      : /\b(three|teen)\b/.test(t)
        ? 3
        : /\b(one|ek)\b/.test(t)
          ? 1
          : 0);
  const edit =
    /make (it|that)|isko|quantity|swap|replace|remove|hata|less spicy|milder|increase|decrease/.test(
      t,
    );
  const c = await cart();
  const pick = t.match(/\b(first|second|third|1st|2nd|3rd)\b/);
  if (s.options?.length && !s.swap && !c.items.length && edit && quantity) {
    s.qty = quantity;
    if (s.options.length === 1) return select(s.options[0], quantity);
    return say("Which dish would you like " + quantity + " of?", {
      foods: s.options,
      phase: "clarify",
    });
  }
  if (
    s.options?.length &&
    (pick || yes.test(t) || /^(add|order) (it|that|this)\b/.test(t))
  ) {
    const n = pick
      ? ["first", "second", "third", "1st", "2nd", "3rd"].indexOf(pick[1]) % 3
      : 0;
    if (!pick && s.options.length > 1)
      return say("Which dish would you like, the first, second or third?", {
        foods: s.options,
        phase: "clarify",
      });
    const d = s.options[n];
    if (!d)
      return say("Which of the listed dishes would you like?", {
        phase: "clarify",
      });
    return select(d, s.qty || 1);
  }
  if (yes.test(t))
    return c.items.length
      ? preview()
      : say("What would you like to add first?", { phase: "clarify" });
  if (/usual|same as last|reorder/.test(t)) {
    const latest = (await m.call("get_order_history")).orders.find(
      (x) => x.status === "DELIVERED",
    );
    if (!latest)
      return say(
        "I don’t have a completed order yet. What would you like today?",
        { phase: "clarify" },
      );
    const { dishes } = await m.call("get_menu", {
      restaurant_id: latest.summary.items[0].restaurant_id,
    });
    s.options = dishes
      .filter((d) => d.open && latest.summary.items.some((x) => x.id === d.id))
      .slice(0, 3);
    s.qty = 1;
    return say(
      s.options.length
        ? "These are still available from your recent order. Which would you like?"
        : "Your usual is unavailable. Shall I find an alternative?",
      { foods: s.options },
    );
  }
  const named = t.replace(/biryanis/g, "biryani").match(names)?.[1];
  let q = quantity || 1;
  let f: Filters = { ...s.filters };
  s.swap = undefined;
  if (edit) {
    const mine = c.items.filter((x) => x.mine);
    const matches = named
      ? mine.filter((x) => x.name.toLowerCase().includes(named))
      : mine;
    const d =
      matches.length === 1
        ? matches[0]
        : !named
          ? mine.find((x) => x.id === s.ref)
          : undefined;
    if (!d) return say("Which dish should I change?", { phase: "clarify" });
    if (/remove|hata/.test(t) && !/replace|swap|kuch aur/.test(t)) {
      const { cart } = await m.call("remove_from_cart", { dish_id: d.id });
      return say("Removed " + d.name + ".", { preview: cart });
    }
    if (quantity || /increase|decrease/.test(t)) {
      const count = quantity || d.quantity + (t.includes("increase") ? 1 : -1);
      if (count <= 0)
        return say("Would you like to remove this dish?", { phase: "clarify" });
      if (s.cap != null && c.total + (count - d.quantity) * d.price > s.cap)
        return say(
          "That would exceed ₹" + s.cap + ". Would you like a cheaper option?",
        );
      await m.call("update_cart_item", { dish_id: d.id, quantity: count });
      s.ref = d.id;
      return preview();
    }
    s.swap = d.id;
    q = d.quantity;
    f = {
      exclude_allergens: f.exclude_allergens,
      diet: f.diet,
      max_eta: f.max_eta,
      restaurant_id: c.items.length > 1 ? d.restaurant_id : undefined,
      max_spice: /less spicy|milder/.test(t) ? d.spice_level - 1 : undefined,
      query: t.split(/ with | for /)[1]?.match(names)?.[1],
    };
  } else {
    const minutes = t.match(/\b(\d+)\s*min(?:ute)?s?\b/);
    const withoutTime = minutes ? t.replace(minutes[0], " ") : t;
    const budget = withoutTime.match(
      /(?:under|below|within|budget(?: of)?|less than|up to|max|upto)\s*(?:rs\.?\s*)?(\d+)|(\d+)\s*(?:ke andar|se kam)/,
    );
    const description = budget
      ? withoutTime.replace(budget[0], " ")
      : withoutTime;
    let ai: Intent | undefined;
    if (interpret && !isPreferenceSearch(description)) {
      try {
        ai = await interpret(text, send);
        mode = "Groq";
      } catch {
        mode = "Local · provider unavailable";
      }
    }
    const specific = t.match(/\bfrom (.+?)(?:,|$)/)?.[1];
    const cuisine = t.match(
      /south indian|north indian|chinese|street food|healthy|seafood/,
    )?.[0];
    const dessert = !specific && /dessert|sweet/.test(t);
    const max = Number(budget?.[1] || budget?.[2] || ai?.max_total);
    if (max > 0) s.cap = max - (/under|below|less than|se kam/.test(t) ? 1 : 0);
    const mins = Number(minutes?.[1] || ai?.max_minutes);
    const diet = /jain/.test(t)
      ? "jain"
      : /vegetarian|\bveg\b/.test(t) && !/non[ -]?veg/.test(t)
        ? "veg"
        : f.diet;
    const requested = [
      ...new Set([
        ...(f.exclude_allergens ?? []),
        ...Object.keys(intolerances).filter((k) =>
          t
            .split(/[,.;]/)
            .some(
              (x) =>
                /allerg|no |without|free|avoid|mat |nahi/.test(x) &&
                intolerances[k].test(x),
            ),
        ),
      ]),
    ] as Profile["allergens"];
    q = quantity || ai?.quantity || 1;
    f = {
      diet,
      exclude_allergens: requested,
      query: specific || (!dessert && named) || ai?.query || undefined,
      cuisine: dessert ? "Desserts" : cuisine || ai?.cuisine || undefined,
      max_eta: mins || undefined,
      min_spice: /spicy|teekha|tikha/.test(t) || ai?.spicy ? 4 : undefined,
      max_spice: /mild|light|kam mirch/.test(t) ? 2 : undefined,
    };
    if (
      (!named &&
        !specific &&
        !cuisine &&
        !dessert &&
        !max &&
        !mins &&
        !/spicy|light|jain|dinner|lunch|breakfast|snack|recommend|suggest|veg |bhook|teekha|tikha/.test(
          t,
        ) &&
        (!ai || ai.ambiguous)) ||
      /^(something nice|surprise me|hello|hi|hey)$/.test(t)
    )
      return say("What kind of food are you in the mood for?", {
        phase: "clarify",
      });
  }
  s.filters = f;
  s.qty = q;
  const replace = c.items.find((x) => x.id === s.swap && x.mine);
  const room =
    (s.cap ??
      (q > 1 && f.query && /order|add|get me/.test(t) ? 100000 : p.budget)) -
    c.total +
    (replace ? replace.quantity * replace.price : 0);
  if (!s.swap && c.items.length) f.restaurant_id = c.items[0].restaurant_id;
  const { dishes } = await m.call("search_restaurants", {
    ...f,
    max_price: Math.floor(room / q),
    limit: 60,
  });
  s.options = distinct(
    dishes.filter(
      (x) =>
        x.id !== s.swap &&
        (!named ||
          !t.includes(" from ") ||
          x.name.toLowerCase().includes(named)),
    ),
  );
  if (!s.options.length) {
    const alternatives = await m.call("get_recommendations", {
      diet: f.diet,
      exclude_allergens: f.exclude_allergens,
      max_price: Math.floor(Math.min(room, s.cap ?? p.budget) / q),
      max_eta: f.max_eta,
      restaurant_id: f.restaurant_id,
      min_spice: f.min_spice,
      max_spice: f.max_spice,
      limit: 20,
    });
    s.options = distinct(alternatives.dishes.filter((x) => x.id !== s.swap));
    return say(
      "I couldn’t find an exact match in " +
        p.city +
        " within your budget and food preferences. " +
        (s.options.length
          ? "Would one of these alternatives work?"
          : "Would you like to change the quantity or budget?"),
      { foods: s.options, phase: "alternative" },
    );
  }
  const top = s.options[0];
  check(allowed(top, p), "This choice conflicts with your profile.");
  if (
    /\border\b|get me|swap|replace|less spicy|hata|^add |kar do/.test(t) &&
    !/do not|don.t|never order|mat karo|cancel/.test(t) &&
    !/show|suggest|dikhao/.test(t)
  )
    return select(top, q);
  return say(
    hi
      ? "Yeh options aapke liye hain. Kaunsa add karu?"
      : "Here are my picks in " +
          p.city +
          " for " +
          q +
          ". Which would you like?",
    { foods: s.options, phase: "suggest" },
  );
}
