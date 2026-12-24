import { names, numbers } from "./actions";
import { prepare } from "./normalize";
import { injection } from "./parse";

type Context = {
  cap?: number;
  unitCap?: number;
  query?: string;
  qty?: number;
  servings?: number;
  cart: boolean;
};
export function changeRequest(text: string, c: Context) {
  const t = prepare(text).canonical.replace(/[.!? ]+$/, "");
  if (injection.test(text)) return;
  const omit = t.match(
    /^(?:no|skip|avoid|exclude|without) (.+?)(?: please)?$/,
  )?.[1];
  if (
    omit &&
    omit.match(names)?.[0] === omit &&
    !/\b(chicken|meat|egg|fish|peanut|milk|prawn|crab|mutton|pork|soy)\b/.test(
      omit,
    )
  )
    return { kind: "omit" as const, omit, query: "find food" };
  const back = t.match(
    /^(?:go |take me )?back(?: to (?:(?:those|the|my|previous|earlier) )?(.+))?$/,
  );
  if (back && (!back[1] || back[1].match(names)?.[0] === back[1]))
    return { kind: "resume" as const, target: back[1], query: "show food" };
  if (/^for (?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)$/.test(t))
    return { kind: "servings" as const, query: t + " people" };
  if (/^(?:बजट हटा दो|बजट हटाओ|बजट भूल जाओ)[।! ]*$/u.test(text.trim()))
    return { kind: "remove" as const, query: "no budget" };
  if (
    /^(?:(?:wapas|vaapas) (?:dikhao|jao)|पिछली खोज दिखाओ)[.! ]*$/i.test(
      text.trim(),
    )
  )
    return { kind: "resume" as const };
  if (
    /^(?:go back to (?:finding |looking for |the )?(?:dinner|lunch|breakfast|food|search|restaurants?|previous search)|resume (?:my |the )?(?:search|previous search)|back to (?:my |the )?(?:search|results)|wapas dikhao|पिछली खोज दिखाओ)$/.test(
      t,
    )
  )
    return { kind: "resume" as const };
  if (
    /^(?:forget|drop|remove|clear) (?:my |the )?(?:budget|price limit)$|^budget hata do$/.test(
      t,
    )
  )
    return { kind: "remove" as const, query: "no budget" };
  if (
    /^(?:not spicy anymore|no (?:more )?spice preference|forget (?:the )?spice|remove (?:the )?spice filter)$/.test(
      t,
    )
  )
    return { kind: "spice" as const };
  const price = t.match(
    /^(?:actually[,]? )?(?:make (?:it|that)|change (?:the |my )?budget to|budget) (?:rs )?(\d{2,5})(?: rupees)?$/,
  );
  if (price && (c.cap != null || c.unitCap != null || t.includes("budget"))) {
    if (
      (c.cart || (c.cap != null && c.unitCap != null)) &&
      !t.includes("budget")
    )
      return { kind: "ambiguous" as const };
    return {
      kind: "replace" as const,
      query:
        "up to " +
        price[1] +
        (c.unitCap != null && c.cap == null ? " each" : ""),
    };
  }
  const correction = t.match(
    /^(?:actually[,]? )?i (?:meant|mean) ([a-z ]+?),? not ([a-z ]+)$/,
  );
  if (correction) {
    const [, next, old] = correction;
    if (
      next.match(names)?.[0] !== next ||
      old.match(names)?.[0] !== old ||
      !c.query?.includes(old) ||
      c.cart
    )
      return { kind: "ambiguous" as const };
    return { kind: "replace" as const, query: "find " + next };
  }
  const qty = t.match(/^make (?:it|that) (\w+) instead of (\w+)$/);
  if (qty) {
    const n = numbers[qty[1]] ?? Number(qty[1]),
      prior = numbers[qty[2]] ?? Number(qty[2]);
    if (
      !Number.isInteger(n) ||
      n < 1 ||
      n > 99 ||
      prior < 1 ||
      !Number.isInteger(prior)
    )
      return { kind: "ambiguous" as const };
    if (c.cart)
      return { kind: "quantity" as const, query: "make it " + n, prior };
    if ((c.servings === prior) === (c.qty === prior))
      return { kind: "ambiguous" as const };
    if (c.servings === prior)
      return { kind: "servings" as const, query: "for " + n + " people" };
    return { kind: "quantity" as const, quantity: n };
  }
  if (
    /^(?:for )?(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|chaar|char|paanch) (?:people|persons?|guests?|diners?|servings?|logon?|log|pax)$/.test(
      t,
    )
  )
    return { kind: "servings" as const };
}
