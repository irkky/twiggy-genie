import { hindiRequest } from "./hindi";
import { normalize } from "./dialogue";

const hundreds: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ek: 1,
  do: 2,
  teen: 3,
  chaar: 4,
  paanch: 5,
};
const tens: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
};
export function detectLanguage(text: string) {
  const devanagari = /[\u0900-\u097f]/.test(text);
  const roman =
    /\b(bhai|dikhao|dikha|chahiye|kuch|mera|mujhe|kaha|kar do|andar|haan|hata|khaana|khana|bina|nahi|sasta|teekha|tikha|shakahari|namaste|rupaye|wala|jaldi|kam mirch|sabse)\b/i.test(
      text,
    );
  if (devanagari) return /[a-z]/i.test(text) ? "hinglish" : "hi";
  if (roman)
    return /\b(order|show|find|food|under|budget|please|add|veg|without|spicy|vegetarian|minutes?|cart|delivery|cheap|best)\b/i.test(
      text,
    )
      ? "hinglish"
      : "hi-Latn";
  return /[a-z]/i.test(text) ? "en" : "unknown";
}

// Keep the lossless normalized input separate from rules-only aliases.
// Protect the restaurant span from spelling, amount and action rewrites.
export function prepare(original: string) {
  const normalized = original.normalize("NFC").trim().replace(/\s+/g, " ");
  const language = detectLanguage(normalized);
  const from = normalized.match(
    /\bfrom\s+([^,?!]+?)(?=,|[?!]|$|\s+(?:under|within|up to|without|below|in \d+ min)\b)/i,
  );
  const restaurant = from?.[1]?.trim();
  const raw = from
    ? normalized.replace(from[0], " from RESTAURANTNAME ")
    : normalized;
  const t = normalize(
    hindiRequest(
      raw
        .replace(/₹\s*([\d,]+)(?=\s*(?:से कम|के अंदर|तक|में))/gu, "$1")
        .replace(/₹\s*([\d,]+)/g, "rs $1")
        .replace(/\b(?:INR|Rs\.?)\s*(?=\d)/gi, "rs ")
        .replace(/(\d)\s*[-–]\s*minutes?/gi, "$1 minutes"),
    ),
  )
    .replace(
      /\b(?:biryani[sz]|biriyani|biryaniy|briyani|biryaani)\b/g,
      "biryani",
    )
    .replace(/\b(roll|pizza|burger)s\b/g, "$1")
    .replace(/\b(?:same as before|same as last time)\b/g, "same as last")
    .replace(
      /^(?:mera |meri )?(?:cart|basket|bag) (?:show|dikhao|dikha do)$/,
      "show cart",
    )
    .replace(/^(?:mera )?cart (?:khali|khaali) kar do$/, "clear cart")
    .replace(/^(?:mera )?total (?:batao|dikhao|show)$/, "show total")
    .replace(/^(.+?) (?:ko )?(?:cart se )?hata (?:do|dena)$/, "remove $1")
    .replace(/^(.+?) (?:cart mein |cart me )?add kar do$/, "add $1")
    .replace(/^delete (.+)$/, "remove $1")
    .replace(
      /^(?:put|pop) (.+?) (?:in|into) (?:my |the )?(?:cart|basket)$/,
      "add $1",
    )
    .replace(/^take (.+?) out of (?:my |the )?cart$/, "remove $1")

    .replace(/\b(?:idlis|idly)\b/g, "idli")
    .replace(/\b(?:dosas|dosaa|dosaah)\b/g, "dosa")
    .replace(/\b(?:restuarant|restraunt)\b/g, "restaurant")
    .replace(/\b(?:paneeer|panner)\b/g, "paneer")
    .replace(/\b(?:vegitari[ae]n|vegitarian|veggie|shakahari)\b/g, "vegetarian")
    .replace(/\b(?:teekha|tikha|teekhi|tikhi|spciy|spicey)\b/g, "spicy")
    .replace(/\b(?:thoda kam mirch|kam teekha|kam spicy)\b/g, "mild")
    .replace(/\b(?:halka|halki)\b/g, "light")
    .replace(/\b(?:dikha do|dikhao|dikhana|suggest karo)\b/g, "show")
    .replace(/\b(?:khana|khaana)\b/g, "food")
    .replace(/\b(?:mujhe|bhai)\b/g, " ")
    .replace(/\b(?:do (?=plate|dosa|idli|biryani|paratha)|2x\b)/g, "two ")
    .replace(
      /\b(?:moongfali|mungfali|peanuts?) (?:nahi|mat dalna|ke bina)\b/g,
      "without peanut",
    )
    .replace(/\bbina\b/g, "without")
    .replace(
      /\b(twenty|thirty|forty|fifty|sixty) minutes?\b/g,
      (_, word) => tens[word] + " minutes",
    )
    .replace(
      /\b(one|two|three|four|five|six|seven|eight|nine|ek|do|teen|chaar|paanch) (hundred|sau)\b/g,
      (_, count) => String(hundreds[count] * 100),
    )
    .replace(/\b(\d+)\s*(?:rupaye|rupees?|rs)\s+(ke andar|se kam)\b/g, "$1 $2")
    .replace(
      /\b(\d+)\s*(?:hours?|hrs?|ghante)\b/g,
      (_, count) => String(Number(count) * 60) + " minutes",
    )
    .replace(/\b(?:half an hour|aadhe ghante)\b/g, "30 minutes")
    .replace(/\b(?:in|within) (?:an|one) hour\b/g, "within 60 minutes")
    .replace(
      /\b(?:can|could|would) you (?:please )?(show|find|recommend|suggest)\b/g,
      "$1",
    )
    .replace(
      /\b(?:i'm craving|i am craving|i feel like|i'd love|i am in the mood for)\b/g,
      "show",
    )
    .replace(
      /\b(?:no more than|not more than|not above|no higher than)\b/g,
      "up to",
    )
    .replace(/\b(?:don't make it spicy|nothing spicy|not too spicy)\b/g, "mild")
    .replace(
      /\brs (\d+)(?!\d)(?!\s*(?:ke andar|se kam|minutes?))\b/g,
      (match, n, offset, input) =>
        /(?:under|below|within|budget(?: of| is)?|than|to|max|upto|at most)\s*$/.test(
          input.slice(0, offset),
        )
          ? match
          : "up to " + n,
    )
    .replace(/\s+/g, " ")
    .trim();
  return { original, normalized, language, restaurant, canonical: t };
}
