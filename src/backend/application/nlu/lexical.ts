import {
  dishTerms,
  correctDish,
  distance,
} from "../../../shared/constants/dish-terms";
import { names } from "./actions";
export function key(s: string) {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\d]+/gu, " ")
    .trim();
}
export { distance };
export function possibleDish(t: string) {
  const text = t
    .replace(
      /^(?:please )?(?:(?:i want|show|find|search for|order|add|get me|suggest|recommend|me|a|an|the|two|one|\d+|large|regular|mild|spicy|vegetarian|veg)\s+)+/,
      "",
    )
    .replace(
      /(?:\s+(?:please|from|under|within|without|below|no|for|up to)\b.*|[.!?]+)$/,
      "",
    )
    .trim()
    .replace(/\s+(?:show|chahiye)$/, "");
  if (
    !/^[a-z ]{4,36}$/.test(text) ||
    dishTerms.includes(text) ||
    /\b(?:menu|chat|nice|dish|what|it|that|one|first|second|third|more|how|yes|no|make|same|option|double|remove|clear|not|never)\b/.test(
      text,
    )
  )
    return;
  const corrected = correctDish(text);
  if (corrected) return { text, query: corrected };
  const scored = dishTerms
    .map((term) => ({ term, d: distance(term, text) }))
    .filter(
      (x) =>
        x.d <= Math.min(2, Math.floor(text.length / 4)) ||
        (x.term.startsWith(text) && text.length >= 5),
    )
    .sort((a, b) => a.d - b.d);
  if (
    !scored.length ||
    scored[1]?.d === scored[0].d ||
    (names.test(text) && !scored[0].term.includes(text.match(names)![0]))
  )
    return;
  return { text, query: scored[0].term };
}
