import type { Food } from "../../../shared/types/food";
import type { Cart } from "../../../shared/types/cart";

import { browsing, ranking } from "../nlu/dialogue";
export { score, ranking, type Ranking } from "../nlu/dialogue";
export function browseIntent(
  t: string,
  s: { options?: Food[]; topic?: string },
  c: Cart,
  named?: string,
) {
  const rank = ranking(t);
  const cart = /\b(cart|bag|basket)\b/.test(t);
  const list =
    /\b(these|those|them|shown|listed|of the (?:two|three)|among|between|which (?:one|is|of))\b/.test(
      t,
    );
  const { menu, more } = browsing(t);
  const constraints =
    /\b(under|within|below|up to|without|exclude|avoid|no|budget|max|minutes?|mins?|vegetarian|jain|mild|spicy)\b/.test(
      t.replace(/(?:more|less|most|least) spicy/g, ""),
    );
  const explicitSearch =
    menu ||
    /\bthan (?:rs\.? *)?\d+\b/.test(t) ||
    constraints ||
    /\b(chinese|healthy|seafood|indian|street food)\b/.test(t) ||
    (!!named &&
      !list &&
      !s.options?.some((x) => x.name.toLowerCase().includes(named)));
  const namedComparison =
    !!named &&
    /^the /.test(t) &&
    (s.options?.filter((d) => d.name.toLowerCase().includes(named)).length ??
      0) > 1;
  const compare =
    rank &&
    ((cart && !/\b(than|instead)\b/.test(t)) ||
      (!explicitSearch &&
        !!s.options?.length &&
        (list ||
          namedComparison ||
          (!rank.relative && !more && s.topic !== "cart"))));
  const edit =
    /\b(replace|swap|switch|remove|make it|increase|decrease)\b/.test(t);
  const browse =
    !edit &&
    !compare &&
    (more ||
      !!rank ||
      menu ||
      /\b(same restaurant|this restaurant|same place)\b/.test(t));
  const fresh =
    menu || /\b(any cuisine|anything different|start over|any dish)\b/.test(t);
  const source =
    cart || (s.topic === "cart" && !list)
      ? c.items
      : s.options?.length
        ? s.options
        : c.items;
  return { rank, browse, more, fresh, source, cart };
}
