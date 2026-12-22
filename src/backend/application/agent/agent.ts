import { normalize, browseIntent, cartIntent } from "./dialogue";
import { browse, distinct } from "./browse";
import {
  smallTalk,
  answerQuestion,
  cartSummary,
  ordinal,
  suggestion,
  noMatch,
} from "./conversation";
import { preferences } from "./preferences";
import { followUp, names, resolveEdit, editCart } from "./follow-ups";
import type { Profile } from "../../../shared/types/profile";
import type { Message } from "../../../shared/types/message";
import type { Filters } from "../../../shared/types/food";
import { check } from "../../domain/problem";
import { allowed } from "../../domain/policies/dietary-policy";
import { cartActions } from "./cart-actions";
import type { State, MCP } from "./agent-types";
import type {
  Intent,
  Send,
  SearchContext,
} from "../../infrastructure/ai/groq-interpreter";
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

export async function respond(
  text: string,
  p: Profile,
  s: State,
  m: MCP,
  send: Send,
  interpret?: (
    text: string,
    send: Send,
    context?: SearchContext,
  ) => Promise<Intent>,
  language?: "en" | "hi",
): Promise<Message> {
  const t = normalize(text);
  if (s.city && s.city !== p.city) {
    s.options = undefined;
    s.focus = undefined;
    s.browse = undefined;
    s.pending = undefined;
    s.swap = undefined;
    s.edit = undefined;
    s.ref = undefined;
    s.filters = {
      diet: s.filters?.diet,
      exclude_allergens: s.filters?.exclude_allergens,
    };
    s.topic = undefined;
    s.qty = undefined;
  }
  s.city = p.city;
  let mode = "Local";
  const say = (text: string, extra: Partial<Message> = {}): Message => ({
    role: "assistant",
    text,
    mode,
    ...extra,
  });
  const hi = !language && hinglish.test(t);
  const greeting = smallTalk(
    language && /^(namaste|namaskar|hello bhai)[.! ]*$/.test(t) ? "hello" : t,
    p.city,
  );
  const clarification = s.edit;
  s.edit = undefined;
  const { cart, preview, select, usual } = cartActions(p, s, m, hi, say);
  if (/^(no|nope|stop|cancel|nahi|nahin|नहीं)[.! ]*$/.test(t)) {
    s.pending = undefined;
    s.focus = undefined;
    s.browse = undefined;
    s.second = false;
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
    const placed = r.order;
    return say(
      placed
        ? "Order placed with " +
            placed.summary.items[0].restaurant +
            " for ₹" +
            placed.summary.total +
            ". I’ll keep you updated here."
        : "Order placed! I’ll keep you updated here.",
      { order: placed },
    );
  }
  s.pending = undefined;
  s.second = false;
  if (greeting) return say(greeting);
  if (
    /\b(don.t|do not|never|mat karo)\b.*\b(cancel|clear|empty|place|order|add|remove|replace|swap)\b/.test(
      t,
    )
  )
    return say("Okay, I haven’t changed your cart or orders.");
  if (
    /^(can i|how (can|do) i|what happens if i|should i|is it possible to) (cancel|clear|empty)\b/.test(
      t,
    )
  )
    return say(
      t.includes("cancel")
        ? "Open Orders to check whether cancellation is still available. I haven’t cancelled anything."
        : "Use Clear cart to remove your items. I’ve left your cart as it is.",
    );
  if (
    /track|status|where is|kaha|cancel (my |the )?order|order cancel/.test(t)
  ) {
    const o = (await m.call("get_order_history")).orders[0];
    if (!o) return say("You have no orders to track yet.");
    const cancel =
      /^(?:please )?(?:cancel (?:my |the )?order|order cancel)(?: please| kar do)?[.! ]*$/.test(
        t,
      );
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
  if (
    /^(?:please )?(?:clear|empty) (?:my |the )?cart(?: please)?[.! ]*$/.test(t)
  ) {
    await m.call("clear_cart");
    Object.keys(s).forEach((k) => delete s[k as keyof State]);
    return say("Your cart is empty.");
  }
  const intent = cartIntent(t);
  const c = await cart();
  const index = ordinal(t);
  const named = t
    .split(" from ")[0]
    .replace(/biryanis/g, "biryani")
    .match(names)?.[1];
  const plan = browseIntent(t, s, c, named);
  if (intent === "history") {
    const last = (await m.call("get_order_history")).orders[0];
    if (!last)
      return say("You don’t have any past orders yet. Your cart is unchanged.");
    return say(
      "Your last order was from " +
        last.summary.items[0].restaurant +
        " for ₹" +
        last.summary.total +
        ". Its status is " +
        last.status.toLowerCase().replaceAll("_", " ") +
        ".",
      { order: last },
    );
  }
  if (intent === "previousCart" || intent === "inspectPrevious") {
    if (!c.items.length)
      return say(
        "Your current cart is empty. I can’t restore a discarded cart. Say “show my last order” to check your order history.",
        { phase: "clarify" },
      );
    if (intent === "previousCart") {
      const result = await preview();
      return {
        ...result,
        text: "I can review the cart you have now. " + result.text,
      };
    }
  }
  if (intent === "review" && !plan.rank) return preview();
  if ((intent === "inspect" || intent === "inspectPrevious") && !plan.rank) {
    s.topic = "cart";
    s.focus = undefined;
    return say(cartSummary(c), c.items.length ? { preview: c } : {});
  }
  if (
    /^(?:start over|reset (?:the )?(?:search|filters)|new search|forget (?:the )?(?:search|filters))[.! ]*$/.test(
      t,
    )
  ) {
    const { exclude_allergens, diet } = s.filters ?? {};
    Object.keys(s).forEach((k) => delete s[k as keyof State]);
    s.filters = { exclude_allergens, diet };
    s.city = p.city;
    return say(
      "I’ve reset the search and kept your dietary restrictions and cart. What would you like to find?",
    );
  }
  if (yes.test(t) && s.topic === "cart") return preview();
  const pick = index != null;
  const nextFilter =
    (s.browse ||
      s.topic === "cart" ||
      (c.items.length && !s.options?.length)) &&
    /^(?:only |make it |something )?(mild|spicy|vegetarian|veg|jain|light|under|within|below|no|without|avoid|up to|budget)\b/.test(
      t,
    );
  if (
    plan.browse ||
    (nextFilter && !/\b(order|add|replace|remove|swap)\b/.test(t))
  ) {
    const result = await browse(t, plan, s, c, p, m, named);
    return say(result.text, result);
  }
  const aboutCart =
    plan.cart ||
    (s.topic === "cart" &&
      !/\b(these|those|suggestions|options|shown|listed)\b/.test(t));
  const answer = answerQuestion(
    t,
    aboutCart ? { ...s, options: undefined } : s,
    c,
    named,
  );
  if (answer) {
    if (aboutCart) {
      s.topic = "cart";
      s.focus = undefined;
    } else if (s.options?.length) s.topic = "offers";
    if (
      !aboutCart &&
      plan.rank &&
      s.focus &&
      /^(?:please )?(?:add|order|get me) (?:the )?/.test(t) &&
      !/\b(not|don.t|never|without|avoid)\b/.test(t)
    ) {
      const selected = s.options?.find((d) => d.id === s.focus);
      if (selected) return select(selected, s.qty ?? 1);
    }
    return say(answer);
  }
  if (
    /^(why|which|is|does|what|how|are|can i)\b/.test(t) &&
    !/usual|last order/.test(t) &&
    /\b(cancel|clear|empty|place|order|remove|replace|swap|first|second|third)\b/.test(
      t,
    )
  )
    return say(
      "I haven’t changed anything. Would you like to see your cart or browse dishes?",
      { phase: "clarify" },
    );
  if (
    /^(?:i meant |actually )?(?:the )?(?:option |number |#)?[123][.! ]*$/.test(
      t,
    ) &&
    s.options?.length &&
    index == null &&
    !s.edit
  ) {
    const choice = s.options[Number(t.match(/[123]/)?.[0]) - 1];
    if (!choice)
      return say("Which of the displayed dishes would you like?", {
        phase: "clarify",
      });
    s.focus = choice.id;
    return say(
      "You picked " +
        choice.name +
        " from " +
        choice.restaurant +
        ". Say “add that” to put it in your cart.",
    );
  }
  const previous = s.filters;
  const budgetReply =
    s.options?.length === 0 && previous && /^\d{2,5}$/.test(t);
  const { description, max, mins } = preferences(
    budgetReply ? "up to " + t : t,
    s,
  );
  if (/\b(don.t|do not|never|mat karo|cancel)\b/.test(t))
    return say("Okay, I’ve left your cart unchanged.");
  const focused = s.options?.find((d) => d.id === s.focus);
  if (
    focused &&
    /^(?:please )?(?:replace|swap|switch) (?:it|this|my item) (?:with|for|to) (?:that|this|it)(?: one)?[.! ]*$/.test(
      t,
    )
  ) {
    const mine = c.items.filter((x) => x.mine);
    if (mine.length !== 1)
      return say("Which cart item would you like to replace?", {
        phase: "clarify",
      });
    s.swap = mine[0].id;
    try {
      return await select(focused, mine[0].quantity);
    } finally {
      s.swap = undefined;
    }
  }
  if (
    focused &&
    /^(?:please )?(?:add|order|get me|i.ll take|i.ll have) (?:it|that|this)(?: one)?(?: please)?[.! ]*$/.test(
      t,
    )
  )
    return select(focused, s.qty ?? 1);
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
      return say(
        s.options.length === 2
          ? "Would you like the first or the second dish?"
          : "Which dish would you like, the first, second or third?",
        {
          foods: s.options,
          phase: "clarify",
        },
      );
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
    if (
      interpret &&
      !refine &&
      !isPreferenceSearch(description) &&
      !/^(mild|light|spicy|veg|vegetarian|jain)[.! ]*$/.test(t)
    ) {
      try {
        ai = await interpret(text, send, {
          city: p.city,
          choices: s.options?.map((x) => x.name),
          cart: c.items.map((x) => x.name),
          focused: focused?.name,
          previousSearch: previous?.query,
          cuisine: previous?.cuisine,
        });
        mode = "Groq";
      } catch {
        mode = "Local · provider unavailable";
      }
    }
    if (
      ai?.comparison &&
      !ai.ambiguous &&
      !named &&
      !quantity &&
      !max &&
      !mins &&
      !/\b(order|add|swap|replace|remove|cancel|confirm|clear|allerg\w*|avoid|without|no)\b/.test(
        t,
      )
    ) {
      s.filters = previous;
      const interpreted = ai.comparison;
      const inferred = browseIntent(interpreted, s, c);
      if (inferred.browse) {
        const result = await browse(interpreted, inferred, s, c, p, m);
        return say(result.text, result);
      }
      const reply = answerQuestion(interpreted, s, c);
      if (reply) return say(reply);
    }
    const specific = t.match(/\bfrom (.+?)(?:,|$)/)?.[1];
    const cuisine = t.match(
      /south indian|north indian|chinese|street food|healthy|seafood/,
    )?.[0];
    const dessert = !specific && /dessert|sweet/.test(t);
    // An ambiguous interpretation must not silently replace a valid search.
    if (ai?.ambiguous) ai = undefined;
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
        !/spicy|mild|vegetarian|\bveg\b|light|jain|dinner|lunch|breakfast|snack|recommend|suggest|veg |bhook|teekha|tikha/.test(
          t,
        ) &&
        (!ai ||
          (!ai.query &&
            !ai.cuisine &&
            !ai.spicy &&
            !ai.max_minutes &&
            !ai.max_total))) ||
      /^(something nice|surprise me|hello|hi|hey)$/.test(t)
    ) {
      s.filters = { ...previous, ...s.filters };
      return say(
        s.options?.length
          ? "I’m not sure which option you mean. You can say “compare these”, “something cheaper”, or choose by number."
          : c.items.length
            ? "Would you like to review your cart, change a quantity, or find a different dish?"
            : "What should I search for? A dish, a budget or a delivery time will help.",
        {
          phase: "clarify",
        },
      );
    }
  }
  s.filters = f;
  s.topic = "offers";
  s.focus = undefined;
  s.browse = undefined;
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
      noMatch(
        p.city,
        Math.min(room, s.cap ?? p.budget),
        q,
        s,
        s.swap ? f.query?.match(names)?.[1] : named,
      ),
      {
        foods: s.options,
        phase: "alternative",
      },
    );
  }
  const top = s.options[0];
  check(allowed(top, p), "This choice conflicts with your profile.");
  if (
    (action.swap || /\border\b|get me|hata|^add |kar do/.test(t)) &&
    !/show|suggest|dikhao/.test(t)
  )
    return select(top, q);
  return say(suggestion(s.options, q, hi), {
    foods: s.options,
    phase: "suggest",
  });
}
