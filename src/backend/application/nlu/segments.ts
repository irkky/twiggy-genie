import { queryTags } from "../../../shared/constants/food-search";
import { prepare } from "./normalize";
import { names } from "./actions";
import { change, parseTurn } from "./parse";

const command =
  /^(?:please )?(?:show|display|list|tell|what|can|how|find|track|search|compare|recommend|suggest|add(?:ing)?|put|remove|delete|order|place|check ?out|review|confirm|cancel|clear(?:ing)?|empty|change|replace|swap|make|do not|don['’]?t|never|no thanks|yes|actually|instead|help|history)\b/i;
const boundary =
  /(?:[,;.!?।](?!\d)\s*|\s+)(?:and then|then|before|after|and|but|also|aur phir|aur|phir|और फिर|और|फिर|&)\s+|[,;.!?।](?!\d)\s*|\s+(?=(?:show|remove|clear|add|track|cancel|confirm|find|actually)\b)/gi;
const secondary =
  /\b(?:dikhao|hata do|kar do|batao)\b|दिखा|हटा|जोड़|बताओ|खाली/iu;
const modifier =
  /^(?:i am (?:vegetarian|veg|jain)|non.veg|under|below|within|without|no |avoid|except|with |extra |in |only |not |make it (?:mild|spicy)|vegetarian|spicy|mild|please$|peanut|egg|dairy|milk|gluten|soy|nut|tree nut|cashew|almond|wheat|bina |kam |delivery|budget|arriv|less than|up to|₹|\d+ min)/i;
export function segment(text: string, whole?: ReturnType<typeof parseTurn>) {
  const readOnly =
    !change.test(whole?.canonical ?? prepare(text).canonical) &&
    !/\b(?:get me|kar do)\b|हटा|जोड़|खाली/i.test(text);
  const parts: { text: string; link: string }[] = [];
  let start = 0,
    link = "";
  for (const match of text.matchAll(boundary)) {
    const end = match.index + match[0].length;
    const left = text.slice(start, match.index).trim(),
      right = text.slice(end).trim();
    if (!left || !right || (/\brs$/i.test(left) && match[0].startsWith(".")))
      continue;
    const join = match[0]
      .replace(/[,;.!?।]/g, "")
      .trim()
      .toLowerCase();
    const next = right.split(/[,;.!?।]/, 1)[0];
    const implicit = !match[0].trim();
    if (
      implicit &&
      (!command.test(right) ||
        (!/\b(?:cart|bag|total|order|it|that)\b/i.test(left) &&
          !names.test(left.toLowerCase())) ||
        /\b(?:to|not|don't|can|you|please|if|would|never|actually|could|should|i|mat)$/i.test(
          left,
        ))
    )
      continue;
    if (readOnly) {
      if (
        whole?.retrieval &&
        /^(and|aur|और|but)$/.test(join) &&
        queryTags(left).length &&
        queryTags(right).length &&
        !command.test(right)
      )
        continue;
      // Descriptions of mood or time qualify a single search.
      if (
        /^(?:(?:i['’]m|i am|feeling) )?(?:broke|hungry|starving|on a (?:tight )?budget|in a hurry|tired|mood off hai)$/i.test(
          left,
        ) &&
        /^(?:what (?:can|should|could) i (?:eat|get|have)|suggest|recommend|show me|kya khau)\b/i.test(
          right,
        )
      )
        continue;
      if (
        join === "after" &&
        /^(?:a |my )?(?:long |rough |busy |bad )?(?:day|shift|work|workout|class|exam)[.?! ]*$/i.test(
          right,
        )
      )
        continue;
      if (
        join === "but" &&
        /^(?:more |less )?(?:filling|comforting|hearty|tangy|affordable)[.?! ]*$/i.test(
          right,
        )
      )
        continue;
      if (
        /^(?:hey|hi|hello|namaste)(?: genie)?$/i.test(left) &&
        /^(?:show|find|recommend|suggest|kuch|i want|i feel)\b/i.test(right)
      )
        continue;
    }
    const objective = command.test(right) || secondary.test(next);
    // An availability predicate is a continuation, not a second task.
    if (
      readOnly &&
      !objective &&
      /^(?:also|aur|और)$/.test(join) &&
      /^(?:available|in stock|on the menu|milta|milti|hai|है|मिलत)/i.test(right)
    )
      continue;
    // A relative clause qualifies the dish or restaurant in the same request.
    if (
      !objective &&
      /^(?:what(?:ever)?|anything|something|whichever|the one) (?:you|they|the chef|the restaurant) (?:recommend|suggest|prefer|have)(?:s|ed)?[.!? ]*$/i.test(
        next,
      )
    )
      continue;
    if (
      !objective &&
      (modifier.test(right) ||
        /^(?:actually|please|instead|no|yes please)$/i.test(left))
    )
      continue;
    if (
      !objective &&
      names.test(prepare(next).canonical) &&
      !/then|after|before/.test(join)
    )
      continue;
    if (
      !objective &&
      !join &&
      !/[;.!?।]/.test(match[0]) &&
      !/\b(?:add|remove|order|clear|cancel|replace)\b/i.test(left)
    )
      continue;
    if (/^(?:actually|instead|please)$/i.test(left)) continue;
    parts.push({ text: left, link });
    start = end;
    link = join;
    if (parts.length === 6) break;
  }
  parts.push({ text: text.slice(start).trim(), link });
  // A single reverse connector is unambiguous. Longer inversions require clarification.
  if (parts.length === 2 && parts[1].link === "after") {
    parts.reverse();
    parts[0].link = "";
    parts[1].link = "then";
  }
  return parts.map((p, i) => {
    const raw = p.text.replace(/^(?:actually|instead)[, ]+/i, "");
    const scoped =
      parts[i + 1]?.link === "then" && /^adding /i.test(raw)
        ? raw.replace(/^adding /i, "add ")
        : i > 0 &&
            /\b(?:cart|basket)\b/i.test(parts[i - 1].text) &&
            /^clear(?:ing)? it[.! ]*$/i.test(raw)
          ? "clear cart"
          : raw;
    return {
      ...p,
      parsed: parts.length === 1 && whole ? whole : parseTurn(scoped),
    };
  });
}
