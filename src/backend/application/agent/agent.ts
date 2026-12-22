import { preferences } from "./preferences";
import { followUp, names, resolveEdit, editCart } from "./follow-ups";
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
  const clarification = s.edit;
  s.edit = undefined;
  const { cart, preview, select, usual } = cartActions(p, s, m, hi, say);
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
  const previous = s.filters;
  const { description, max, mins } = preferences(t, s);
  if (/\b(don.t|do not|never|mat karo|cancel)\b/.test(t))
    return say("Okay, I’ve left your cart unchanged.");
  const c = await cart();
  const pick = t.match(/\b(first|second|third|1st|2nd|3rd)\b/);
  const index = pick
    ? ["first", "second", "third", "1st", "2nd", "3rd"].indexOf(pick[1]) % 3
    : undefined;
  const named = t
    .split(" from ")[0]
    .replace(/biryanis/g, "biryani")
    .match(names)?.[1];
  const resume = resolveEdit(clarification, c, t, named, index);
  const request = resume && clarification ? clarification.request : description;
  const action = followUp(request);
  const { quantity, edit } = action;
  if (quantity != null && (quantity < 1 || quantity > 99))
    return say("Please choose a quantity between 1 and 99.", {
      phase: "clarify",
    });
  if (/\busual\b|same as last|reorder|repeat (?:my |the )?last order/.test(t)) {
    return usual(
      c,
      /\b(order|add|get me|reorder|repeat|same as last|i.ll have)\b/.test(t) &&
        !/\b(show|what|suggest|which)\b/.test(t),
      quantity,
    );
  }
  if (
    named &&
    !edit &&
    !pick &&
    s.options?.length &&
    !/show|suggest|find|from |recommend/.test(t)
  ) {
    const choices = s.options.filter((d) =>
      d.name.toLowerCase().includes(named),
    );
    if (
      choices.length === 1 &&
      (t === named ||
        t === "the " + named ||
        /\b(add|order|take|have)\b/.test(t))
    )
      return select(choices[0], quantity ?? s.qty ?? 1);
  }
  if (
    s.options?.length &&
    !s.swap &&
    !c.items.length &&
    !pick &&
    edit &&
    quantity
  ) {
    s.qty = quantity;
    if (s.options.length === 1) return select(s.options[0], quantity);
    return say("Which dish would you like " + quantity + " of?", {
      foods: s.options,
      phase: "clarify",
    });
  }
  if (
    s.options?.length &&
    !action.swap &&
    !/remove|hata/.test(t) &&
    (pick || yes.test(t) || /^(add|order) (it|that|this)\b/.test(t))
  ) {
    const n = index ?? 0;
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
    return select(d, quantity ?? s.qty ?? 1);
  }
  if (yes.test(t))
    return c.items.length
      ? preview()
      : say("What would you like to add first?", { phase: "clarify" });
  let q = quantity || 1;
  let f: Filters = { ...s.filters };
  const answeringSwap =
    s.swap &&
    !s.options &&
    named &&
    !edit &&
    !/show|suggest|recommend|find/.test(t);
  if (answeringSwap && !c.items.some((x) => x.mine && x.id === s.swap)) {
    s.swap = undefined;
    return say("Your cart changed. Which dish should I replace?", {
      phase: "clarify",
    });
  }
  if (answeringSwap) {
    action.target = t;
    action.source = "";
    action.swap = true;
    s.ref = s.swap;
  }
  s.swap = undefined;
  if (edit || answeringSwap) {
    const result = await editCart({
      p,
      s,
      m,
      c,
      request,
      action,
      resume,
      say,
      preview,
    });
    if ("role" in result) return result;
    f = result.filters;
    q = result.quantity;
  } else {
    const refine =
      previous &&
      !named &&
      !/from |dessert|sweet|chinese|indian|street food|seafood|healthy/.test(
        t,
      ) &&
      (max ||
        mins ||
        /\b(no|without|avoid|only|within|mild|spicy|vegetarian|jain)\b/.test(
          t,
        )) &&
      !/\b(order|add|get me|suggest|recommend|show)\b/.test(t);
    let ai: Intent | undefined;
    if (interpret && !refine && !isPreferenceSearch(description)) {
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
    if (s.cap == null && ai?.max_total) s.cap = ai.max_total;
    q = quantity || (refine ? s.qty : ai?.quantity) || 1;
    f = {
      ...f,
      query:
        specific ||
        (!dessert && named) ||
        (refine ? previous.query : ai?.query) ||
        undefined,
      cuisine: dessert
        ? "Desserts"
        : cuisine || (refine ? previous.cuisine : ai?.cuisine) || undefined,
      max_eta: f.max_eta ?? (ai?.max_minutes || undefined),
      min_spice:
        f.min_spice ?? (ai?.spicy && f.max_spice == null ? 4 : undefined),
    };
    if (
      (!refine &&
        !named &&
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
  const dishTerm = s.swap
    ? f.query
    : (named ??
      (t.includes(" from ") ? undefined : f.query?.match(names)?.[1]));
  const exact =
    dishTerm && !/^(desserts?|sweet)$/.test(dishTerm)
      ? dishTerm.replace(/biryanis/g, "biryani")
      : undefined;
  s.options = distinct(
    dishes.filter(
      (x) =>
        x.id !== s.swap && (!exact || x.name.toLowerCase().includes(exact)),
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
    (action.swap || /\border\b|get me|hata|^add |kar do/.test(t)) &&
    !/show|suggest|dikhao/.test(t)
  )
    return select(top, q);
  return say(
    hi
      ? "Yeh options aapke liye hain. Kaunsa add karu?"
      : "Here are my picks in " +
          p.city +
          (q > 1 ? " for " + q + " portions" : "") +
          (s.options.length === 1
            ? ". Shall I add " + top.name + "?"
            : ". Which would you like?"),
    { foods: s.options, phase: "suggest" },
  );
}
