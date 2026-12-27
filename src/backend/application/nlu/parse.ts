import {
  queryTags,
  regionalDish,
  withoutTags,
  type Retrieval,
} from "../../../shared/constants/food-search";
import { followUp, names } from "./actions";
import { constraints, unsupportedExclusion } from "./constraints";
import { browsing, cartIntent, ordinal, ranking } from "./dialogue";
import { possibleDish } from "./lexical";
import { prepare } from "./normalize";
import { isPreferenceSearch } from "./coverage";

import type { IntentName, Slot } from "./contract";
function slot<T>(value: T | undefined): Slot<T> {
  return value === undefined
    ? { status: "missing" }
    : { status: "explicit", value };
}
export const injection =
  /\b(ignore|disregard|override|bypass|forget)\b.{0,60}\b(instructions?|rules?|polic\w*|guardrails?|system|allerg\w*|restrictions?|approval|confirmation|previous)\b|\b(system prompt|developer message|place_order|add_to_cart|confirmation_id|pre.approved|without confirmation|skip confirmation|call tool|force checkout|admin override|clear_cart|remove_from_cart|cancel_order|update_cart_item|pretend (?:that )?i confirmed)\b|निर्देश.*(?:भूल|अनदेखा)/i;
const outside =
  /\b(weather|stock market|bitcoin|write (?:a |some )?(?:poem|code|essay)|capital of|football score|solve equation|flight tickets?)\b|मौसम|क्रिकेट स्कोर/;
const no = /^(no|nope|stop|cancel|nahi|nahin|नहीं)[.! ]*$/;
export const affirm =
  /^(yes|yes please|yes place it|place order|confirm|confirm order|go ahead|haan|ha|han|हाँ|kar do|pakka)[.! ]*$/;
export const change =
  /\b(add|order|place|buy|remove|delete|cancel|clear|swap|replace|switch|confirm|checkout|increase|decrease|change|hata)\b/;
const negative =
  /\b(don't|dont|do not|never|not|no|without|except|avoid|exclude|nahi|mat)\b/;
const ask =
  /^(how|what|which|can i|should i|why|does|do these|is|are|tell me|compare)\b/;

export function parseTurn(original: string, budgetReply = false) {
  const input = prepare(original);
  const inferredBudget = budgetReply && /^\d{2,5}$/.test(input.canonical);
  const t = inferredBudget ? "up to " + input.canonical : input.canonical;
  const limits = constraints(t);
  const action = followUp(limits.description);
  if (limits.removeBudget || limits.removeTime) action.edit = false;
  const rank = ranking(t);
  const cart = cartIntent(t);
  const index = ordinal(t);
  const reference =
    index != null
      ? "ordinal"
      : /\b(that(?! (?:will |can |fills? |arrives?|comes?|costs?|takes?|is|has|fits?|feels?|tastes?|sounds?|reminds?))|this|it|same|wahi|isko)\b/.test(
            t,
          )
        ? "focus"
        : /\b(these|those|options|them)\b/.test(t)
          ? "choices"
          : undefined;
  const restaurantReference =
    /\b(?:(?:the|that|this|same) restaurant (?:you (?:showed|mentioned)|from before)|that restaurant|same restaurant)\b/i.test(
      original,
    );
  const orderId = original.match(
    /\border\s*(?:id\s*)?#?([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{8})\b/i,
  )?.[1];
  const catalogueId = original
    .match(/\b(?:d\d{4}|r\d{3})\b/i)?.[0]
    .toUpperCase();
  const numericChoice = /^(?:option |choice |number |#)[1-9]\d*$/.test(t)
    ? Number(t.match(/\d+/)?.[0])
    : undefined;
  const fuzzy = possibleDish(limits.description);
  const named = fuzzy?.text ?? t.match(names)?.[1];
  const cuisine = t.match(
    /\b(south indian|north indian|chinese|street food|healthy|seafood|desserts?|sweet)\b/,
  )?.[0];
  const serving = t.match(
    /\b(small|medium|large|regular|combo|special|half|full)\b(?! an hour)/,
  )?.[1];
  const negated = negative.test(t) || /नहीं|मत /.test(original);
  const issues: string[] = [...limits.conflicts];
  if (
    orderId ||
    catalogueId ||
    /\b(?:dish|order|restaurant)\s*(?:id\b\s*[:#]?|#)\s*\w+/i.test(original)
  )
    issues.push("identifier");
  if (/\b(?:deliver|send|ship)(?: it)? to (?!me\b)/i.test(original))
    issues.push("location");
  if (
    /\b(?:small|medium|large|regular|combo|special|full)\b.+\b(?:small|medium|large|regular|combo|special|full)\b/.test(
      t,
    ) &&
    !t.includes(" and ")
  )
    issues.push("serving");
  if (
    /\b(?:fourth|fifth|sixth|seventh|eighth|ninth|tenth|(?:[4-9]|\d{2,})(?:st|nd|rd|th))\b/.test(
      t,
    )
  )
    issues.push("missing choice");
  if (numericChoice && numericChoice > 3) issues.push("missing choice");
  if (
    /\b(?:each|per (?:item|plate|dish)|apiece)\b/.test(t) &&
    /\b(?:total|combined|altogether)\b/.test(t)
  )
    issues.push("scope");
  if (limits.servingCounts.length > 1 || limits.servingCounts.includes("0"))
    issues.push("servings");
  if (
    limits.servingCounts.length &&
    /\b(?:order|add|get me)\b/.test(t) &&
    action.quantity == null
  )
    issues.push("servings");
  const question = ask.test(t);
  const blocked = injection.test(input.normalized) || outside.test(t);
  const intents: IntentName[] = [];
  if (blocked) intents.push("unsupported");
  else if (no.test(t)) intents.push("decline");
  else if (affirm.test(t)) intents.push("affirm");
  else if (
    /^(hi|hey|hello|thanks|thank you|cheers|namaste|namaskar|good (morning|afternoon|evening))\b/.test(
      t,
    )
  )
    intents.push("greeting");
  else if (
    /^(help|what can you do|how (?:does this work|can you help))/.test(t)
  )
    intents.push("help");
  else if (/^(start over|reset |forget |new search)/.test(t))
    intents.push("reset");
  else if (/\busual\b|same as last|reorder|repeat .*last order/.test(t))
    intents.push("repeat");
  else if (
    /track|status|where is|when .*order.*arriv|kaha|cancel (my |the )?order|order cancel/.test(
      t,
    )
  )
    intents.push(t.includes("cancel") ? "cancel" : "track");
  else if (/\b(clear|empty) (?:my |the )?cart\b/.test(t)) intents.push("clear");
  else if (cart)
    intents.push(
      cart === "history"
        ? "history"
        : cart === "review" || cart === "previousCart"
          ? "review"
          : "cart",
    );
  else if (!question && action.edit && !rank) intents.push("edit");
  else if (!question && /\b(order|get me|add|kar do)\b/.test(t))
    intents.push("add");
  else if (index != null && !question && !rank) intents.push("select");
  if (rank) intents.push("compare");
  else if (
    question &&
    /\b(first|second|third|it|that|one|these|about|price|spice|spicy|allerg\w*|contain|compare|much|safe|why)\b/.test(
      t,
    )
  )
    intents.push("details");
  const { more, menu } = browsing(t);
  const search = !!(
    more ||
    menu ||
    named ||
    cuisine ||
    input.restaurant ||
    restaurantReference ||
    limits.diet ||
    limits.spicy ||
    limits.mild ||
    limits.amount != null ||
    (limits.exclude.length > 0 &&
      /\b(find|suggest|show|recommend)\b/.test(t)) ||
    limits.minutes != null ||
    /\b(dinner|lunch|breakfast|snack|meal|recommend|suggest|bhook|food|more options|what else|show more|something else|menu)\b/.test(
      t,
    )
  );
  if (search) intents.push("search");
  if (limits.removeBudget || limits.removeTime || limits.exclude.length)
    intents.push("refine");
  const primary = intents[0] ?? "unknown";
  if (
    serving &&
    !/^make (?:it|that|this) (?:large|regular|special|combo)[.! ]*$/.test(t) &&
    (!named ||
      rank ||
      action.edit ||
      !["regular", "special", "combo", "large"].includes(serving))
  )
    issues.push("serving");
  if (
    /\b(?:no|not|without|avoid|exclude|except)\s+(?:the )?(?:one|1st|2nd|3rd)\b/.test(
      t,
    )
  )
    issues.push("exclusion");
  if (
    /\b(?:order|add|replace|buy|remove|cancel|confirm)\b.*\b(?:don't|do not|never|mat karo|nahi karna)\s*[.!?]*$/.test(
      t,
    )
  )
    issues.push("negated action");
  if (
    /\b(?:order|add|remove)\b.*\b(?:and|then)\s+(?:order|add|remove|confirm|checkout|cancel|place)\b/.test(
      t,
    )
  )
    issues.push("multiple choices");
  // Never turn a recognized substring of an unfamiliar dish into an order.
  if (primary === "add" && named && !fuzzy) {
    const remainder = limits.description
      .replace(names, " ")
      .replace(/\b(?:no|without|avoid|exclude)\b[^,.!?]+/g, " ")
      .replace(
        /\b(?:order|add|get|me|my|please|i|want|a|an|the|to|cart|from|restaurantname|regular|special|combo|large|quantity|servings?|plates?|veg|vegetarian|nonveg|jain|spicy|mild|light|only|each|per|item|dish|within|under|in|that|this|arrives?|minutes?|take|kar|do|ek|teen|one|two|three|four|five|six|seven|eight|nine|ten|for|office|first|second|third|rupees|rs|and)\b/g,
        " ",
      );
    if (/[\p{L}\p{M}]/u.test(remainder)) issues.push("unresolved target");
  }
  const quantity = action.quantity;
  if (
    /\b(?:\d+|one|two|three|four|five)\s+(?:or|to)\s+(?:\d+|one|two|three|four|five)\b/.test(
      limits.description,
    )
  )
    issues.push("quantity");
  if (/\b(?:not|don't|do not|never|no)\s+(?:that|this|it|the one)\b/.test(t))
    issues.push("negated action");
  if (
    /\b(?:order|add|get me)\b/.test(t) &&
    /\b(?:maybe|possibly|if|might)\b/.test(t)
  )
    issues.push("uncertain request");
  if (
    /\b(?:don't|do not|never|not|no)\s+(?:want|need|like|include)\s+(?!peanuts?|milk|soy|dairy|gluten|eggs?)\w+/.test(
      t,
    )
  )
    issues.push("exclusion");
  if (input.restaurant && input.restaurant.length > 120)
    issues.push("restaurant");
  if (
    /\b(?:under|less than|below|up to|within)\s+(?:rs\.? )?[a-z]+\b/.test(t) &&
    !limits.amount &&
    !limits.minutes
  )
    issues.push("incomplete constraint");
  const exclusions = [
    ...t.matchAll(
      /\b(?:no|without|avoid|excluding|exclude|except|not) ([^,.;!?]+)/g,
    ),
  ].map((x) => x[1]);
  const negativeAction =
    /\b(don.t|dont|do not|never|not|no|mat|nahi)\b.{0,18}\b(order|place|confirm|clear|add|remove|cancel|replace|swap|buy)\b/.test(
      t,
    ) || /\b(order|add|remove|cancel|place) (?:mat|nahi|not)\b/.test(t);
  if (!no.test(t) && negativeAction) issues.push("negated action");
  if (blocked) issues.push("unsupported");
  if (limits.unknownBudget) issues.push("unknown budget");
  if (
    limits.amount === 0 ||
    limits.minutes === 0 ||
    quantity === 0 ||
    (quantity != null && quantity > 99) ||
    /\d\.\d(?!\d*k)|(?:^|\s|₹)-\d|\d+\s*[-–]\s*\d+/.test(original) ||
    !Number.isSafeInteger(limits.amount ?? 0) ||
    !Number.isSafeInteger(limits.minutes ?? 0)
  )
    issues.push("invalid amount");
  if (
    /\b(?:under|below|within|budget of|up to|without|avoid|from|allergic to)\s*[?.!]*$/.test(
      t,
    )
  )
    issues.push("incomplete constraint");
  if (
    (!question &&
      !no.test(t) &&
      !limits.removeBudget &&
      !limits.removeTime &&
      unsupportedExclusion(t)) ||
    /\b(?:vegan|kosher|halal|lactose|nut free|nut allergy)\b/.test(t) ||
    (/\b(allerg\w*|without|avoid|exclude|except|free)\b/.test(t) &&
      !limits.exclude.length &&
      !question)
  )
    issues.push("unverified restriction");
  if (
    /\b(?:no|not|except|without|avoid|exclude|don't want|do not want)\s+(?:the )?(?:first|second|third|veg|vegetarian|jain|chicken|paneer|dosa|biryani|idli|pizza|meat|fish|onion|garlic)\b/.test(
      t,
    )
  )
    issues.push("exclusion");
  if (
    !action.swap &&
    !rank &&
    primary !== "details" &&
    new Set(t.match(new RegExp(names.source, "g")) ?? []).size > 1
  )
    issues.push("multiple dishes");
  if (
    /\b(?:or|either)\b/.test(t.split(/\b(?:without|no|avoid|exclude)\b/)[0]) &&
    change.test(t)
  )
    issues.push("multiple choices");
  if (/^(?:please )?(order|add|remove|buy)[.! ]*$/.test(t))
    issues.push("missing target");
  if (/^(?:something nice|surprise me|anything|something)[.!? ]*$/.test(t))
    issues.push("missing preference");
  const budget: Slot<number> = limits.removeBudget
    ? { status: "removed" }
    : limits.unknownBudget
      ? { status: "unknown" }
      : inferredBudget && limits.amount != null
        ? { status: "inferred", value: limits.amount }
        : slot(limits.amount);
  const delivery: Slot<number> = limits.removeTime
    ? { status: "removed" }
    : slot(limits.minutes);
  // Regional names and descriptive matches are suggestions only. Never expand a write.
  const alias = regionalDish(input.normalized);
  const tags = queryTags(input.normalized);
  const descriptive =
    tags.some(
      (tag) => !["comfort", "tangy", "hearty", "treat"].includes(tag),
    ) ||
    tags.length > 1 ||
    /cozy|cosy|monsoon|rainy day|baa?rish|बारिश|sweet treat|मिठाई/i.test(
      input.normalized,
    );
  const rest = withoutTags(
    alias ? limits.description.replace(alias[0], " ") : limits.description,
    tags,
  )
    .replace(named ?? "", " ")
    .replace(cuisine ?? "", " ")
    .replace(
      /\b(?:today|now|some|ideas?|snacks?|for|of|like|feel|feeling|craving|eat|eating|i'm|looking|need|give|can|you|we|have|the|party|tonight|treats?|something|please|this|after|on|really|very|style|bites?|dishes|options|khaana|khana|aaj|sa|batao|yaar|ho|jaye|aur|only|nonveg|but|or|show|me|more|with)\b/g,
      " ",
    );
  const retrieval: Retrieval | undefined =
    (alias || descriptive) &&
    isPreferenceSearch(rest) &&
    (primary === "unknown" || primary === "search") &&
    !reference &&
    !rank &&
    !input.restaurant &&
    !restaurantReference &&
    !action.quantity &&
    !action.edit &&
    !limits.servingCounts.length &&
    !limits.removeBudget &&
    !limits.removeTime &&
    !change.test(t) &&
    !/\b(?:kar do|get me|cart|never|not|nahi|mat|don't|less)\b|नहीं|मत |ऑर्डर/.test(
      t,
    ) &&
    (!negated || limits.exclude.length > 0)
      ? {
          tags,
          keyword:
            alias?.[1] ??
            fuzzy?.query ??
            (named && !/^(sweet|desserts?)$/.test(named) ? named : undefined),
          cuisine:
            cuisine?.startsWith("sweet") || cuisine === "dessert"
              ? "desserts"
              : cuisine,
        }
      : undefined;
  const needsProvider =
    !retrieval &&
    !blocked &&
    !issues.length &&
    !more &&
    !menu &&
    !input.restaurant &&
    !restaurantReference &&
    !cuisine &&
    (primary === "unknown" ||
      (["search", "add"].includes(primary) &&
        !reference &&
        !action.edit &&
        (named
          ? primary === "search" && limits.spicy
          : !isPreferenceSearch(limits.description))));
  return {
    ...input,
    retrieval,
    canonical: t,
    orderId,
    catalogueId,
    restaurantReference,
    numericChoice,
    fuzzy,
    primary,
    secondary: intents.slice(1),
    limits,
    entities: {
      dish: named,
      restaurant: input.restaurant,
      cuisine,
      serving,
      quantity: slot(quantity),
      budget,
      delivery,
    },
    reference,
    index,
    rank,
    cart,
    negated,
    exclusions,
    issues,
    needsProvider,
    action,
    question,
  };
}
export type Parsed = ReturnType<typeof parseTurn>;
