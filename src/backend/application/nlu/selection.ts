import { names, numbers } from "./actions";
import { ordinal, ranking, score } from "./dialogue";
import { prepare } from "./normalize";
import type { Food } from "../../../shared/types/food";

// Whole-utterance grammar for an explicit request involving displayed items.
// No model text, inferred quantity, fuzzy matches or IDs enter this function.
export function selection(text: string, options: Food[], focus?: string) {
  if (
    !options.length ||
    /[?₹]|\b(no|not|never|don't|dont|without|if|unless|when|or|except|nahi|mat|do not)\b|नहीं|मत |अगर|बिना/i.test(
      text,
    )
  )
    return;
  const raw = text
    .trim()
    .toLowerCase()
    .replace(/(?:ओर्डर|ओडर|ओरर|आडर|ऑर्डर)/gu, " order ")
    .replace(/आलू (?:का )?परा[ठथ][ेा]/gu, " aloo paratha ")
    .replace(/परा[ठथ][ेा]/gu, " paratha ")
    .replace(/सेकें?ड|दूसर[ेा]/gu, " second ")
    .replace(/(?:काट|कार्ट) में डाल दो/gu, " add ")
    .replace(/कर दो|करो/gu, " ")
    .replace(/दो(?: ठो| पीस| प्लेट)?(?![\p{L}\p{M}])/gu, " two ")
    .replace(/क्वांटिटी/gu, " quantity ")
    .replace(/(?:वाला|वाले|को|मेरे लिए)/gu, " ")
    .replace(/(?:ठीक है|हाँ|हां)/gu, " okay ")
    .replace(/[,।!]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const cleaned = raw
    .replace(/^(?:(?:okay|ok|yes|haa|haan|please|actually) )+/, "")
    .replace(
      /(?: please| for me| mere liye| in my cart| to my cart| into my cart| in the cart| to the cart|[.])+$/g,
      "",
    );
  const { canonical: t, restaurant } = prepare(cleaned);
  if (
    restaurant ||
    /^(?:my |the |this |that )order[.! ]*$|^my order |^order (?:of|for) /i.test(
      t,
    )
  )
    return;
  const explicit = /\b(?:add|order|buy|get me|put)\b/.test(t);
  const choose =
    /^(?:let's go with|go with|i'll take|i choose|i want|choose|pick) /.test(t);
  const named = t.match(names)?.[0];
  const rank = ranking(t);
  const index = ordinal(t);
  const change = /^make (?:it|that) /.test(t);
  if (
    !explicit &&
    !choose &&
    !change &&
    index == null &&
    !(named && /दो कर दो/.test(text))
  )
    return;
  if (rank?.relative) return;
  let rest = t
    .replace(names, " ITEM ")
    .replace(
      /\b(?:the )?(first|second|third|1st|2nd|3rd|cheapest|fastest|quickest|highest rated|spiciest|mildest|sabse sasta)(?: one| wala| wali| wale| option| dish)?\b/,
      " INDEX ",
    )
    .replace(/\b(?:this|that) one\b/, "that")
    .replace(/\b(?:kar do|kar dena|karo|ko|ka|wali|wale|wala)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const quantities =
    rest.match(
      /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|teen|chaar|paanch|do)\b/g,
    ) ?? [];
  const qty = quantities[0]
    ? (numbers[quantities[0]] ??
      (quantities[0] === "do" ? 2 : Number(quantities[0])))
    : undefined;
  if (quantities.length > 1 || (qty != null && (qty < 1 || qty > 99)))
    return { problem: "quantity" } as const;
  if (qty)
    rest = rest.replace(new RegExp("\\b" + quantities[0] + "\\b"), " Q ");
  rest = rest.replace(/\s+/g, " ").trim();
  if (
    !/^(?:(?:please|i want to|can you|could you|let's go with|go with|i'll take|i choose|i want|choose|pick|place an order|place the order|get me|make it|make that|order|add|put|buy|for|the|this|it|that|of|my|quantity|qty|portions?|plates?|ITEM|INDEX|Q|and order)(?: |$))+$/.test(
      rest,
    )
  )
    return;
  if (/\b(?:quantity|qty)\b/.test(rest) && !qty)
    return { problem: "quantity" } as const;
  if (
    (rest.match(/\b(?:order|buy|add|put|get me)\b/g)?.length ?? 0) > 1 &&
    !/order add$/.test(rest)
  )
    return;
  if (!named && index == null && !rank && !/\b(that|it|this)\b/.test(rest))
    return { problem: "choice", qty } as const;
  if (rank && index != null) return { problem: "choice" } as const;
  let available = options.filter(
    (d) => !named || d.name.toLowerCase().includes(named),
  );
  if (index != null) available = available.filter((d) => d === options[index]);
  else if (rank) {
    const best = Math.min(...available.map((d) => score(d, rank)));
    available = available.filter((d) => score(d, rank) === best);
  } else if (!named && focus)
    available = available.filter((d) => d.id === focus);
  if (!available.length && named && index == null && !rank) return;
  if (available.length !== 1)
    return {
      problem: "choice",
      qty,
      choices: available.length ? available : options,
    } as const;
  return {
    dish: available[0],
    qty,
    explicit,
    change,
    index: options.indexOf(available[0]),
  } as const;
}
