import type { Parsed } from "../nlu/parse";
import { change, injection } from "../nlu/parse";
import { prepare } from "../nlu/normalize";
import { names } from "../nlu/actions";
import type { Proposal } from "../nlu/proposal";
import {
  matchesAttribute,
  queryTags,
  regionalDish,
} from "../../../shared/constants/food-search";
import { familyName, meals } from "../../../shared/recommendations";
import type { Food } from "../../../shared/types/food";
import type { Cart } from "../../../shared/types/cart";
import type { Profile } from "../../../shared/types/profile";
import { search } from "../../domain/catalogue/search";
import { applyPreferences, included } from "./preferences";
import { distinct, explain } from "./recovery";
import type { MCP, State } from "./agent-types";
import { localize } from "./conversational-replies";
import type { Language } from "./wording";

import type { Discovery } from "./operation";
const bread = /\b(?:roti|chapati|chapatti|naan|kulcha|phulka)\b/;
const cuisines =
  /\b(?:north indian|south indian|chinese|street food|healthy|seafood|desserts?)\b/;
const normalize = (s: string) =>
  prepare(s)
    .canonical.replace(/[?!.।]+$/, "")
    .trim();
const betweenWords = (s: string) => s.replace(/[^\p{L}\p{M}\d]+/gu, " ").trim();
const quoted = (s: string, t: string) =>
  (" " + betweenWords(t) + " ").includes(" " + betweenWords(s) + " ");

// Reject individual bad search fields. An adjective or a copied constraint
// is not evidence of a named listing, even when it occurs in the request.
export function dishTargets(raw: Parsed, hint?: Proposal) {
  const text = raw.canonical;
  const local = Array.from(
    text.matchAll(new RegExp(names.source + "|" + bread.source, "g")),
    (m) => m[0],
  );
  const supplied = hint?.dishes?.length
    ? hint.dishes
    : hint?.target
      ? [hint.target]
      : [];
  const terms = supplied
    .map(normalize)
    .filter(
      (t) =>
        t.length > 1 &&
        t.length <= 60 &&
        /^[\p{L}\p{M} -]+$/u.test(t) &&
        quoted(t, text) &&
        !cuisines.test(t) &&
        !queryTags(t).length &&
        !change.test(t) &&
        !/\b(?:spicy|mild|vegetarian|veg|food|something|anything|kuch|hot|cheap|dishes|dinner|lunch|breakfast|snack|filling|khana|under|within|without|avoid|allergy|budget|hungry)\b/.test(
          t,
        ) &&
        !(hint?.constraints ?? []).some((x) => normalize(x) === t) &&
        (!local.length ||
          local.some((x) => quoted(x, t)) ||
          /\b(?:or|ya)\b|या/.test(text)),
    );
  const canonical = (s: string) => regionalDish(s)?.[1] ?? s;
  return [
    ...new Set(
      [...local.filter((x) => !terms.some((t) => quoted(x, t))), ...terms].map(
        canonical,
      ),
    ),
  ];
}

export function discovery(
  raw: Parsed,
  state: State,
  hint?: Proposal,
): Discovery | undefined {
  const t = raw.canonical;
  if (injection.test(t) || /\bgo with\b/.test(t)) return;
  const keep =
    /^(?:don['’]?t remove(?: it)?|keep (?:it|that|the (?:spice )?filter)|mat hatao)[, ]+(?:show|find|suggest|dikhao)\b/.test(
      t,
    );
  if (
    keep &&
    state.filters &&
    !names.test(t) &&
    !raw.entities.cuisine &&
    !raw.limits.diet &&
    !raw.limits.exclude.length &&
    !/\d|₹|allerg|without|avoid|except|\b(?:no|add|order|cart|clear|cancel)\b/.test(
      t,
    )
  )
    // Keeping the filter after a miss asks for other dishes, not the rejected match.
    return {
      kind: "discover",
      dishes: state.alternativeFor ? [] : (state.searchTerms ?? []),
      keep: true,
    };
  const read =
    hint &&
    !hint.ambiguous &&
    hint.action === "none" &&
    ["search", "recommend"].includes(hint.intent);
  const categorySwitch =
    !!raw.entities.cuisine &&
    t.replace(/[.!?]+$/, "") === "switch to " + raw.entities.cuisine;
  const namedQuestion =
    raw.primary === "details" &&
    /^(?:what|how) about /.test(t) &&
    dishTargets(raw).some(
      (name) =>
        t
          .replace(/^(?:what|how) about (?:some |the )?/, "")
          .replace(/[.!?]+$/, "") === name,
    );
  if (
    (hint && !read && !hint.ambiguous) ||
    (change.test(t) && !categorySwitch) ||
    raw.negated ||
    raw.restaurant ||
    raw.restaurantReference ||
    raw.orderId ||
    raw.catalogueId ||
    raw.index != null ||
    raw.rank ||
    raw.action.quantity ||
    raw.fuzzy ||
    raw.retrieval ||
    raw.limits.unknownBudget ||
    raw.limits.servingCounts.length ||
    raw.issues.some(
      (i) => i !== "multiple dishes" && i !== "multiple choices",
    ) ||
    (!namedQuestion &&
      !categorySwitch &&
      !["unknown", "search", "refine"].includes(raw.primary)) ||
    /\b(?:more|again|same|previous|cheaper|cart|compare|instead of|allerg\w*|why|ingredients?|made of|from|what is|go back)\b/.test(
      t,
    ) ||
    (/\d|₹/.test(t) && raw.limits.amount == null && !raw.limits.minutes)
  )
    return;
  const multi = /\b(?:or|ya)\b|या/.test(t);
  const dishes = dishTargets(raw, read ? hint : undefined);
  const cuisine =
    raw.entities.cuisine ??
    (read && hint.cuisine && quoted(normalize(hint.cuisine), t)
      ? normalize(hint.cuisine)
      : undefined);
  if (cuisine && /^(sweet|desserts?)$/.test(cuisine)) return;
  const occasion =
    read && hint.occasion && quoted(hint.occasion, t)
      ? hint.occasion
      : undefined;
  const spice = raw.limits.spicy
    ? "spicy"
    : raw.limits.mild
      ? "mild"
      : read &&
          (hint.spice === "mild" || hint.spice === "spicy") &&
          // Only an explicit preference may replace an existing hard limit.
          !(
            state.casualSpice === false &&
            (state.filters?.min_spice || state.filters?.max_spice)
          )
        ? hint.spice
        : undefined;
  if (
    dishes.length > 4 ||
    (dishes.length > 1 && !multi) ||
    (raw.issues.length && dishes.length < 2)
  )
    return;
  if (
    state.searchTerms?.length &&
    state.display &&
    state.display.until > Date.now() &&
    !dishes.length &&
    !cuisine &&
    !occasion &&
    !hint?.craving &&
    (spice ||
      raw.limits.amount != null ||
      raw.limits.minutes ||
      raw.limits.diet ||
      raw.limits.exclude.length)
  )
    return { kind: "discover", dishes: state.searchTerms, spice, keep: true };
  if (
    !namedQuestion &&
    !categorySwitch &&
    !hint?.dishes?.length &&
    !hint?.cuisine &&
    !hint?.spice &&
    !hint?.target &&
    !(multi && dishes.length > 1) &&
    !dishes.some((x) => bread.test(x))
  )
    return;
  if (!dishes.length && !cuisine && !spice) return;
  // Existing dialogue handles refinements and relative comparisons.
  if (
    !dishes.length &&
    !cuisine &&
    state.filters?.query &&
    hint?.relation !== "switch" &&
    !/\b(?:kuch|something|food|dishes)\b/.test(t)
  )
    return;
  return { kind: "discover", dishes, cuisine, spice, occasion };
}

function varied(all: Food[], first: Food[] = []) {
  const seen = new Set<string>();
  const diverse = all.filter((d) => {
    const key = familyName(d);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return distinct([...first, ...diverse, ...all]);
}
export async function discover(
  op: Discovery,
  raw: Parsed,
  s: State,
  p: Profile,
  c: Cart,
  m: MCP,
  lang: Language,
) {
  const tr = localize(lang);
  const previous = s.filters;
  const terms =
    op.keep && !s.alternativeFor && previous?.query
      ? [previous.query]
      : op.dishes;
  applyPreferences(
    { ...raw.limits, spicy: op.spice === "spicy", mild: op.spice === "mild" },
    s,
  );
  const f = (s.filters = {
    ...s.filters,
    query: terms.length === 1 ? terms[0] : undefined,
    cuisine: op.keep ? previous?.cuisine : op.cuisine,
    restaurant_id: c.items[0]?.restaurant_id,
  });
  const max_price = Math.min(
    s.unitCap ?? Infinity,
    (s.cap ?? p.budget) - c.total,
  );
  const { dishes } = await m.call("search_restaurants", {
    open_only: false,
    restaurant_id: f.restaurant_id,
    limit: 500,
  });
  const pool = dishes.filter((d) => included(d, s));
  const catalogue = search(pool, { cuisine: f.cuisine, open_only: false }, p);
  const groups = (terms.length ? terms : [undefined]).map((query) => {
    // A restaurant containing the dish name does not make all its items matches.
    const matches = catalogue.filter(
      (d) => !query || quoted(query, d.name.toLowerCase()),
    );
    const eligible = search(matches, { ...f, query: undefined, max_price }, p);
    if (op.occasion) {
      const occasion = op.occasion;
      const timely = (name: string) =>
        occasion === "celebration"
          ? matchesAttribute(name, occasion)
          : meals[occasion === "snack" ? "evening snacks" : occasion].test(
              name,
            );
      eligible.sort((a, b) => Number(timely(b.name)) - Number(timely(a.name)));
    }
    return { query, matches, eligible };
  });
  const misses = groups.filter((g) => !g.eligible.length);
  const missing = misses
    .map((g) => g.query ?? f.cuisine)
    .filter(Boolean)
    .join(" / ");
  const all = groups.flatMap((g) => g.eligible);
  const foods = varied(
    all,
    groups.flatMap((g) => g.eligible.slice(0, 1)),
  );
  s.qty = 1;
  s.topic = "offers";
  s.options = foods;
  s.focus = foods[0]?.id;
  s.suggestedId = s.focus;
  s.browse = undefined;
  s.searchTerms = terms.length > 1 ? terms : undefined;
  s.alternativeFor = missing.slice(0, 120) || undefined;
  const reason = misses.length
    ? explain(
        misses.flatMap((g) => g.matches),
        { ...f, max_price },
        p,
      )
    : undefined;
  const noMatch = missing
    ? tr(
        "No eligible match for " + missing + ". ",
        missing + " का कोई विकल्प नहीं मिला। ",
        missing + " ka match nahi mila. ",
      )
    : "";
  if (!foods.length) {
    const flatbread = terms.some((x) => bread.test(x));
    const similar = varied(
      search(pool, { ...f, query: undefined, max_price }, p).filter((d) =>
        flatbread ? /paratha/i.test(d.name) : terms.length > 0 && !reason,
      ),
    );
    s.options = similar;
    s.focus = s.suggestedId = similar[0]?.id;
    const unavailable =
      noMatch ||
      tr(
        "No dishes match these filters. ",
        "इन शर्तों में कोई डिश नहीं मिली। ",
        "In filters mein kuch nahi mila. ",
      );
    return {
      phase: "alternative",
      foods: similar.length ? similar : undefined,
      text:
        unavailable +
        (similar.length
          ? tr(
              "Would you like to try ",
              "क्या आप यह आज़माना चाहेंगे? ",
              "Ye try karoge? ",
            ) +
            similar[0].name +
            " · ₹" +
            similar[0].price
          : reason && lang === "en"
            ? reason
            : tr(
                "Try a different dish?",
                "कोई दूसरी डिश देखें?",
                "Kuch aur dekhein?",
              )),
    };
  }
  const d = foods[0];
  return {
    phase: misses.length ? "alternative" : "suggest",
    foods,
    text:
      noMatch +
      tr("How about ", "क्या आप यह आज़माना चाहेंगे? ", "Ye kaisa rahega? ") +
      d.name +
      " · " +
      d.restaurant +
      " · ₹" +
      d.price +
      " · " +
      d.rating +
      "/5 · " +
      d.eta +
      tr(" min", " मिनट", " min") +
      (f.min_spice ? " · 🌶 " + d.spice_level + "/5" : ""),
  };
}
