import { dishTerms, names } from "./actions";
export function key(s: string) {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\d]+/gu, " ")
    .trim();
}
// Small bounded edit-distance window. Never used to authorize a selection.
export function distance(a: string, b: string) {
  if (a.length > 80 || b.length > 80 || Math.abs(a.length - b.length) > 3)
    return Infinity;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + Number(a[i - 1] !== b[j - 1]),
      );
    row = next;
  }
  return row[b.length];
}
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
    .trim();
  if (
    !/^[a-z ]{4,36}$/.test(text) ||
    dishTerms.includes(text) ||
    /\b(?:what|it|that|one|first|second|third|more|how|yes|no|make|same|option|double|remove|clear|not|never)\b/.test(
      text,
    )
  )
    return;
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
