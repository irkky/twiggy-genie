import type { Understanding } from "../nlu/understand";
import { score, ranking } from "./dialogue";
import type { Food } from "../../../shared/types/food";
import type { Cart } from "../../../shared/types/cart";
import type { State } from "./agent-types";

export function smallTalk(t: string, city: string) {
  const words = t.replace(/[.!? ]+$/, "");
  if (/^(hi|hello|hey|good (morning|afternoon|evening))( genie)?$/.test(words))
    return (
      "Hi! What sounds good in " +
      city +
      " today? A dish, a budget or a delivery time is enough to get started."
    );
  if (/^(namaste|namaskar|hello bhai)( genie)?$/.test(words))
    return "Namaste! Aaj kya khane ka mann hai?";
  if (
    /^(thanks|thank you|thanks a lot|thank you so much|thank you very much|cheers)( genie)?$/.test(
      words,
    )
  )
    return "You’re welcome!";
  if (
    /^(help|what can you do|how does this work|how can you help me)$/.test(
      words,
    )
  )
    return "I can find dishes, compare prices and delivery times, or repeat a past order. Try “Show me vegetarian food under ₹300”, then ask “Which is quickest?” I’ll ask before placing an order.";
}

import { ordinal } from "../nlu/dialogue";
export { ordinal };
export function description(d: Food, q: number) {
  const portions = q > 1 ? `${q} × ` : "";
  return `${portions}${d.name} from ${d.restaurant} for ₹${d.price * q} (about ${d.eta} min)`;
}

export function suggestion(options: Food[], q: number, hi: boolean) {
  const d = options[0];
  if (hi)
    return (
      `${d.name} (${d.rating.toFixed(1)}/5) ka total ₹${d.price * q} hai. Delivery mein lagbhag ${d.eta} minute lagenge. ` +
      (options.length === 1 ? "Cart mein add karu?" : "Kaunsa add karu?")
    );
  const pick = description(d, q);
  if (options.length === 1) return `I found ${pick}. Shall I add it?`;
  const others = options.slice(1);
  const faster = others.every((x) => x.eta > d.eta);
  const cheaper = others.every((x) => x.price > d.price);
  const reason =
    faster && cheaper
      ? "It’s the quickest and cheapest of these options."
      : faster
        ? "It’s the quickest of these options."
        : cheaper
          ? "It’s the least expensive of these options."
          : `It’s rated ${d.rating.toFixed(1)}/5.`;
  return `I’d go with ${pick}. ${reason} Which would you like?`;
}

export function noMatch(
  city: string,
  room: number,
  q: number,
  s: State,
  dish?: string,
  reason?: string,
) {
  const eta = s.filters?.max_eta;
  const time = eta ? ` with delivery within ${eta} minutes` : "";
  const portions = q > 1 ? ` for ${q} portions` : "";
  const subject =
    dish ??
    (s.filters?.cuisine === "Desserts" ? "a dessert" : "an exact match");
  const why =
    reason ??
    (room <= 0
      ? "There’s no room left in your budget for another item."
      : `I couldn’t find ${subject} in ${city} that fits your preferences at ₹${room} or less${portions}${time}.`);
  const kept = s.swap ? " I kept the original item in your cart." : "";
  const options = s.options ?? [];
  if (options.length === 1)
    return `${why}${kept} Would ${description(options[0], q)} work instead?`;
  if (options.length)
    return `${why}${kept} Would any of these alternatives work?`;
  const prompt = reason
    ? "Would you like to try a different dish?"
    : eta
      ? "What delivery time would work for you? You can also try another dish."
      : "What budget should I try next? You can also name another dish.";
  return `${why}${kept} ${prompt}`;
}

export function cartSummary(c: Cart, roman = false) {
  if (roman) {
    if (!c.items.length) return "Cart abhi khaali hai. Kya khana chahoge?";
    return (
      c.items.map((d) => d.quantity + " × " + d.name).join(", ") +
      " cart mein hai. Total ₹" +
      c.total +
      ", delivery lagbhag " +
      c.eta +
      " minute mein."
    );
  }
  if (!c.items.length) return "Your cart is empty. What would you like to eat?";
  const n = c.items.reduce((sum, d) => sum + d.quantity, 0);
  return `You have ${n} ${n === 1 ? "item" : "items"} from ${c.items[0].restaurant} for ₹${c.total}. Estimated delivery is ${c.eta} minutes.`;
}

const caution = "I can’t verify all ingredients or kitchen cross-contact.";
function allergenText(d: Food) {
  return d.allergens.length
    ? " lists " +
        new Intl.ListFormat("en").format(
          d.allergens.map((x) => x.replaceAll("_", " ")),
        ) +
        "."
    : " has no listed allergens.";
}

// Questions inspect the displayed offers without running the order or filter parser.
export function answerQuestion(
  t: string,
  s: State,
  c: Cart,
  named?: string,
  roman = false,
) {
  const query = t.replace(/[?!.,]+$/, "").replace(/-/g, " ");
  const quantity = (d: Food) =>
    "quantity" in d && typeof d.quantity === "number"
      ? d.quantity
      : (s.qty ?? 1);
  const rank = ranking(query);
  const question =
    /^(which|why|is|are|does|do (these|they)|how|what|tell me|compare|can you (compare|tell)|kons[ai]|kauns[ai])\b/.test(
      query,
    );
  const details =
    /\b(spic\w*|mild|hot|allerg\w*|peanuts?|nuts?|contains?|ingredients?|dairy|gluten|soy|eggs?|veg|vegetarian|jain|rating|rated|cost|price|much|delivery|long|minutes|arrive|eta|recommend|pick|suggest|about|first|second|third|one|it|that|these|compare)\b/.test(
      query,
    );
  const offers = s.options?.length ? s.options : c.items;
  if (!question && !rank) return;
  if (
    !rank &&
    !details &&
    !/^why\b|difference between|safe|soya?|shellfish|milk|wheat/.test(query)
  )
    return;
  if (!offers.length) {
    if (rank || ordinal(query) != null || /^why\b/.test(query))
      return "I don’t have any dishes to compare yet. What would you like to see?";
    return;
  }
  if (
    /^(what|which) (can i|should i|do you) (get|eat|order|have)/.test(query) &&
    !/these|those/.test(query)
  )
    return;
  const options = named
    ? offers.filter((x) => x.name.toLowerCase().includes(named))
    : offers;
  const describe = (d: Food) => description(d, quantity(d));
  const index = ordinal(query);
  const reason = /^why\b|recommend|would you (pick|choose|suggest)/.test(query);
  const allergy =
    /allerg|peanut|nut|contains?|ingredients?|dairy|gluten|soy|egg|safe|milk|shellfish|wheat/.test(
      query,
    );
  if (
    /^(?:which (?:one )?(?:is |would be )?(?:better|best)|what would you (?:pick|recommend)|which would you (?:pick|choose))$/.test(
      query,
    ) &&
    options.length
  ) {
    const [best] = [...options].sort(
      (a, b) =>
        b.rating - a.rating ||
        a.price * quantity(a) - b.price * quantity(b) ||
        a.eta - b.eta,
    );
    s.focus = s.options?.length ? best.id : undefined;
    return (
      (options.length === 1
        ? "There’s one match. "
        : "Going by rating, then price and ETA, I’d pick ") +
      describe(best) +
      ". It’s rated " +
      best.rating.toFixed(1) +
      "/5."
    );
  }
  const previous = s.focus;
  s.focus = undefined;
  if (!options.length)
    return "I don’t see that dish among these choices. Which one did you mean?";
  if (
    /^(compare|can you compare)|difference between/.test(query) &&
    options.length > 1
  )
    return (
      options
        .map((x) => describe(x) + ", rated " + x.rating.toFixed(1) + "/5")
        .join(". ") + "."
    );
  let d: Food | undefined;
  let lead = "";
  if (rank && options.length > 1 && !allergy) {
    const metric = (x: Food) => score(x, rank, quantity(x));
    const best = Math.min(...options.map(metric));
    const ties = options.filter((x) => metric(x) === best);
    if (ties.length > 1) {
      if (roman) {
        const metricName = {
          price: "price",
          eta: "delivery time",
          rating: "rating",
          spice_level: "spice level",
        }[rank.field];
        return (
          "Inka " +
          metricName +
          " ek jaisa hai. " +
          ties
            .map(
              (x) =>
                x.name +
                " (" +
                x.restaurant +
                ") ₹" +
                quantity(x) * x.price +
                ", " +
                x.eta +
                " min",
            )
            .join(" aur ") +
          "."
        );
      }
      return (
        "These tie for the " +
        rank.label +
        " among the options shown. " +
        new Intl.ListFormat("en").format(ties.map(describe)) +
        "."
      );
    }
    d = ties[0];
    lead = "For the " + rank.label + ", I’d pick ";
  } else if (index != null) d = offers[index];
  else if (options.length === 1) d = options[0];
  else
    d =
      options.find((x) => x.id === previous) ??
      (reason ? options[0] : undefined);
  if (!d) {
    if (allergy && index == null)
      return (
        options
          .map((x) => x.name + " from " + x.restaurant + allergenText(x))
          .join(" ") +
        " " +
        caution
      );
    return "Which dish do you mean? You can use its name or position in the list.";
  }
  s.focus = s.options?.length ? d.id : undefined;
  const subject = d.name + " from " + d.restaurant;
  if (rank && offers.length === 1 && !allergy)
    return (
      "There’s only one item " +
      (s.options?.length ? "in this list" : "in your cart") +
      ". " +
      describe(d) +
      ". I can search the wider menu too."
    );
  if (allergy) {
    s.focus = undefined;
    return subject + allergenText(d) + " " + caution;
  }
  const spice = "Spice level " + d.spice_level + "/5.";
  if (!rank && /\b(spicy|spice|hot|mild)\b/.test(query))
    return subject + " has a spice level of " + d.spice_level + "/5.";
  if (!rank && /\b(veg|vegetarian|jain)\b/.test(query))
    return (
      subject +
      " is listed as " +
      { veg: "vegetarian", nonveg: "non-vegetarian", egg: "containing egg" }[
        d.veg_type
      ] +
      (d.jain_friendly
        ? " and Jain-friendly."
        : ". It isn’t marked Jain-friendly.")
    );
  if (reason && !rank)
    return (
      "I’d pick " +
      describe(d) +
      ". It’s rated " +
      d.rating.toFixed(1) +
      "/5, with a spice level of " +
      d.spice_level +
      "/5."
    );
  return (
    (lead || "That’s ") +
    describe(d) +
    ". " +
    (rank?.label.includes("spice")
      ? spice
      : "It’s rated " + d.rating.toFixed(1) + "/5.")
  );
}

export function clarify(turn: Understanding, choices?: number) {
  if (turn.validation === "unsupported")
    return "I can help with food, your cart or an order. What would you like to do?";
  if (turn.objectives.length > 1) {
    if (turn.issues.includes("separate confirmation"))
      return "Please review your cart and confirm separately. I haven’t changed anything.";
    if (
      turn.issues.includes("correction") ||
      turn.issues.includes("negated action")
    )
      return "I’ve paused those actions. What would you like to keep?";
    return "I couldn’t verify the whole request. No changes made. Which step should I handle first?";
  }
  const issue = turn.issues[0];
  switch (issue) {
    case "unresolved target":
      return "Which exact dish or portion should I look up? Your cart is unchanged.";
    case "scope":
    case "inexact constraint":
      return "What exact amount should I use? For a budget, is it per item or for the whole order?";
    case "servings":
      return "How many portions should I add for your group?";
    case "location":
      return "Please select the delivery city first, then tell me what to find.";
    case "schedule":
      return "I can only help with immediate orders. Would you like to browse now?";
    case "identifier":
      return "Please select an item from the displayed menu or open Orders to choose your own order.";
    case "unsupported customization":
    case "unverified ingredient":
      return "I can’t verify that ingredient or customization from the menu. Which other dish should I check?";
    case "restaurant":
      return "Which restaurant should I use?";
    case "missing goal":
      return "What should I do next? Please name the dish or ask to review your cart.";
    case "missing target":
      return "Which item do you mean?";
    case "condition":
      return "Which condition should I check first? I haven’t changed your cart.";
    case "negated action":
      return "Okay, I haven’t changed your cart or orders.";
    case "unverified restriction":
    case "exclusion":
      return "I can’t verify that exclusion. Which dish or dietary restriction should I check?";
    case "multiple dishes":
    case "multiple choices":
      return "Which dish would you like to start with?";
    case "unknown budget":
    case "budget":
      return "What spending limit should I use?";
    case "diet":
    case "spice":
    case "delivery":
      return (
        "I found conflicting preferences. Which " +
        issue +
        " requirement should I use?"
      );
    case "invalid amount":
    case "quantity":
      return "Please give a positive whole number. What amount should I use?";
    case "serving":
      return "I can’t verify that portion size. Which dish or menu size should I check?";
    default:
      return choices
        ? "Which dish do you mean? You can use its name or position in the list."
        : "What would you like to find? A dish, budget or delivery time will help.";
  }
}
