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

export function ordinal(t: string) {
  const word = t.match(/\b(first|second|third|1st|2nd|3rd)\b/)?.[1];
  return word
    ? ["first", "second", "third", "1st", "2nd", "3rd"].indexOf(word) % 3
    : undefined;
}

function description(d: Food, q: number) {
  const portions = q > 1 ? `${q} × ` : "";
  return `${portions}${d.name} from ${d.restaurant} for ₹${d.price * q} (about ${d.eta} min)`;
}

export function suggestion(options: Food[], q: number, hi: boolean) {
  const d = options[0];
  if (hi)
    return (
      `${d.name} ka total ₹${d.price * q} hai. Delivery mein lagbhag ${d.eta} minute lagenge. ` +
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
) {
  const eta = s.filters?.max_eta;
  const time = eta ? ` with delivery within ${eta} minutes` : "";
  const portions = q > 1 ? ` for ${q} portions` : "";
  const subject =
    dish ??
    (s.filters?.cuisine === "Desserts" ? "a dessert" : "an exact match");
  const why =
    room <= 0
      ? "There’s no room left in your budget for another item."
      : `I couldn’t find ${subject} in ${city} that fits your preferences at ₹${room} or less${portions}${time}.`;
  const kept = s.swap ? " I kept the original item in your cart." : "";
  const options = s.options ?? [];
  if (options.length === 1)
    return `${why}${kept} Would ${description(options[0], q)} work instead?`;
  if (options.length)
    return `${why}${kept} Would any of these alternatives work?`;
  const prompt = eta
    ? "What delivery time would work for you? You can also try another dish."
    : "What budget should I try next? You can also name another dish.";
  return `${why}${kept} ${prompt}`;
}

export function cartSummary(c: Cart) {
  if (!c.items.length) return "Your cart is empty. What would you like to eat?";
  const n = c.items.reduce((sum, d) => sum + d.quantity, 0);
  return `You have ${n} ${n === 1 ? "item" : "items"} from ${c.items[0].restaurant} for ₹${c.total}. Estimated delivery is ${c.eta} minutes.`;
}

function comparison(t: string, quantity: (d: Food) => number) {
  if (
    /\b(cheapest|cheaper|least expensive|lowest price|sasta|sabse sasti)\b/.test(
      t,
    )
  )
    return {
      metric: (d: Food) => d.price * quantity(d),
      label: "lowest price",
    };
  if (/\b(fastest|quickest|soonest|faster|arrives? first|jaldi)\b/.test(t))
    return { metric: (d: Food) => d.eta, label: "shortest delivery estimate" };
  if (
    /\b(best rated|highest rated|best rating|highest rating|top rated)\b/.test(
      t,
    )
  )
    return { metric: (d: Food) => -d.rating, label: "highest rating" };
  if (/\b(spiciest|hottest)\b/.test(t))
    return {
      metric: (d: Food) => -d.spice_level,
      label: "highest spice level",
    };
  if (/\b(mildest|least spicy)\b/.test(t))
    return { metric: (d: Food) => d.spice_level, label: "lowest spice level" };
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
export function answerQuestion(t: string, s: State, c: Cart, named?: string) {
  const query = t.replace(/[?!.,]+$/, "").replace(/-/g, " ");
  const quantity = (d: Food) =>
    "quantity" in d && typeof d.quantity === "number"
      ? d.quantity
      : (s.qty ?? 1);
  const rank = comparison(query, quantity);
  const question =
    /^(which|why|is|are|does|do (these|they)|how|what|tell me|compare|can you (compare|tell)|kons[ai]|kauns[ai])\b/.test(
      query,
    );
  const details =
    /\b(spic\w*|mild|hot|allerg\w*|peanuts?|nuts?|contains?|ingredients?|dairy|gluten|soy|eggs?|veg|vegetarian|jain|rating|rated|cost|price|much|delivery|long|minutes|arrive|eta|recommend|pick|suggest|about|first|second|third|one|it|that|these|compare)\b/.test(
      query,
    );
  const offers = s.options?.length ? s.options : c.items;
  if (
    !question &&
    !(
      rank &&
      /^(the )?(cheapest|fastest|quickest|spiciest|mildest|best rated|highest rated)( one)?$/.test(
        query,
      )
    )
  )
    return;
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
    const { metric } = rank;
    const best = Math.min(...options.map(metric));
    const ties = options.filter((x) => metric(x) === best);
    if (ties.length > 1) {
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
