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
  char: 4,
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
    /\b(bhai|dikhao|dikha|chahiye|kuch|mera|mujhe|kaha|kar do|andar|haan|hata|khaana|khana|rakhna|rakho|bina|nahi|sasta|teekha|tikha|shakahari|namaste|rupaye|wala|jaldi|kam mirch|sabse|se kam|wapas|aaj|chatpata|chatpati|bhook|khau|paise|khaun|pasand|dikhaao|yaar|kaisa|chalega|batao|meri|jaisa|kya|naya|kitna|kitni|aayega|lagega|khao|badiya|kurkura|kurkuri|golgappe|nashta|baarish)\b/i.test(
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
    /\b(?:from|at|menu of)\s+(?!most\b|least\b|home\b|\d+ (?:am|pm)\b)([^,?!]+?)(?=,|[?!]|\.?$|\s+(?:under|within|up to|without|below|in \d+ min)\b)/i,
  );
  const restaurant = from?.[1]?.trim();
  const raw = from
    ? normalized.replace(from[0], " from RESTAURANTNAME ")
    : normalized;
  const t = normalize(
    hindiRequest(
      raw
        .replace(/लेमन (?:राइस|चावल)/gu, "lemon rice")
        .replace(/जीरा (?:राइस|चावल)/gu, "jeera rice")
        .replace(/[०-९]/g, (n) => String(n.charCodeAt(0) - 2406))
        .replace(/आध[ाे] घंट[ाे]/gu, "30 minutes")
        .replace(/प्याज़?|प्याज/gu, "onion")
        .replace(/लहसुन/gu, "garlic")
        .replace(/बहुत तीख[ाी]/gu, "spicy")
        .replace(
          /दो (?=बड़े|बड़ी|पिज्जा|कॉफी|थाली|सलाद|रोल|बिरयानी|मसाला|वड़े|लोग)/gu,
          "two ",
        )
        .replace(/बड़[ेीा]/gu, "large")
        .replace(/लोगों? के लिए|लोग के लिए/gu, "people")

        .replace(
          /\b(?:rs\.?|inr)\s*(\d+(?:\.\d+)?)k\b/gi,
          (_, n) => "rs " + Number(n) * 1000,
        )
        .replace(/₹\s*(\d+(?:\.\d+)?)k\b/gi, (_, n) => "rs " + Number(n) * 1000)
        .replace(
          /\b(?:option|choice|number)\s+(one|two|three)\b/gi,
          (_, n) =>
            ["first", "second", "third"][
              ["one", "two", "three"].indexOf(n.toLowerCase())
            ],
        )
        .replace(
          /\b(?:option|choice|number)\s*#?([1-3])\b/gi,
          (_, n) => ["", "first", "second", "third"][Number(n)],
        )
        .replace(/₹\s*([\d,]+)(?=\s*(?:से कम|के अंदर|तक|में))/gu, "$1")
        .replace(/₹\s*([\d,]+)/g, "rs $1")
        .replace(/\b(?:INR|Rs\.?)\s*(?=\d)/gi, "rs ")
        .replace(/(\d)\s*[-–]\s*minutes?/gi, "$1 minutes"),
    ),
  )
    .replace(
      /^how about (?=(?:something|some|a |an |food|lunch|dinner|breakfast)\b)/,
      "suggest ",
    )
    .replace(
      /^(?:what (?:can|could) i (?:get|eat|have)|what(?:'s| is) available) for (?:rs ?)?(\d{2,5})(?: rupees)?[.?! ]*$/,
      "suggest food up to $1",
    )
    .replace(
      /^(?:kitna time lagega|kitni der lagegi|kab tak aayega)[?!. ]*$/,
      "how long for that",
    )
    .replace(
      /^(?:hi|hey|hello|namaste)(?: genie)?[,! ]+(?=(?:show|find|recommend|suggest|kuch|i want|i feel)\b)/,
      "",
    )
    .replace(
      /\b(?:biryani[sz]|biriyani|biryaniy|briyani|biryaani)\b/g,
      "biryani",
    )
    .replace(/\b(?:ek|one) (?:hour|ghanta)\b/g, "60 minutes")
    .replace(
      /\b(?:ek|do|teen|chaar|paanch) (?:ghante|hours?)\b/g,
      (_, word) => String(hundreds[word] * 60) + " minutes",
    )
    .replace(/\b(?:aadha|adha|aadhe) ghant[ae]\b/g, "30 minutes")
    .replace(/\b(?:aadha|half) (?:hr|hour)\b/g, "30 minutes")
    .replace(/\b(?:pyaaz|pyaz|pyaaj|onions?)\b/g, "onion")
    .replace(/\b(?:lehsun|lahsun)\b/g, "garlic")
    .replace(/\b(onion|garlic) (?:nahi|nahin|mat dalna)\b/g, "without $1")
    .replace(
      /\b(?:extra|very|bahut|bohot) (?:spicy|teekha|tikha|teekhi)\b/g,
      "spicy",
    )
    .replace(/\b(?:sambhar|sambar)\b/g, "sambar")
    .replace(/\b(?:gol ?gappas?|puchka|panipuri)\b/g, "pani puri")
    .replace(/\b(?:kadhai|karahi)\b/g, "kadai")
    .replace(/\b(?:dosai|dhosas?)\b/g, "dosa")
    .replace(
      /\b(?:ek|do|teen|char|chaar|paanch) (?=(?:large |regular |small |masala |paneer |cold )?(?:coffee|pizza|roll|burger|thali|people|paratha|samosa|idli|dosa|biryani|plate|salad|upma|chicken|rajma|vada|pasta|paneer|serving))/g,
      (v) => String(hundreds[v.trim()]) + " ",
    )
    .replace(/\b(?:samose|samosas)\b/g, "samosa")
    .replace(
      /\b(roll|pizza|burger|coffee|salad|paratha|thali|brownie|naan)s\b/g,
      "$1",
    )
    .replace(/\b(?:same as before|same as last time)\b/g, "same as last")
    .replace(
      /^(?:mera |meri )?(?:cart|basket|bag) (?:show|dikhao|dikha do)$/,
      "show cart",
    )
    .replace(
      /^(?:(?:mera|meri) )?(?:cart|bag|basket) (?:mein|me) kya (?:hai|hain)[?!. ]*$/,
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

    .replace(/\bsweets\b/g, "sweet")
    .replace(/\b(?:idlis|idly)\b/g, "idli")
    .replace(/\b(?:dosas|dosaa|dosaah)\b/g, "dosa")
    .replace(/\b(?:restuarant|restraunt)\b/g, "restaurant")
    .replace(/\b(?:paneeer|panner)\b/g, "paneer")
    .replace(/\b(?:vegitari[ae]n|vegitarian|veggie|shakahari)\b/g, "vegetarian")
    .replace(/\b(north|south) india\b/g, "$1 indian")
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
    .replace(/\b(\d+)\s*(?:rupaye|rupay|rupee|bucks)\b/g, "$1 rupees")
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
      /\b(?:no more than|not more than|not above|nothing (?:above|over)|no higher than)\b/g,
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
    .replace(
      /\b(breakfast|lunch|dinner|meal|snacks?) for (\d+|one|two|three|four|five|six|seven|eight|nine|ten)(?=$|[.,!?]| (?:under|within|below|please|with|without|in)\b)/g,
      "$1 for $2 people",
    )
    .replace(
      /^(?:actually[, ]+|ab |bas )?(?:just |sirf )?(\d+|one|two|three|four|five|ek|do|teen|chaar|paanch)(?: hi)? (?:rakhna|rakho|kar dena|kar do)[.! ]*$/,
      (_, n) => "make it " + (n === "do" ? "2" : n),
    )
    .replace(
      /^(?:actually,? )?(?:just |only )(\d+|one|two|three|four|five) (?:please|instead)[.! ]*$/,
      "make it $1",
    )
    .replace(
      /^(?:kaun ?sa|kon ?sa) (?:better|best|achha|accha) hai[!? ]*$/,
      "which one is better",
    )
    .replace(
      /^(?:can|could) you compare (these|them|those)[?! ]*$/,
      "compare $1",
    )
    .replace(
      /^(?:show me |tell me about )?(?:that|this|wahi|wo|woh) (?:one|wala)[.!? ]*$/,
      "tell me about that",
    )
    .replace(
      /^((?:please )?(?:show|find|suggest|recommend|list|search) .+?) instead[?!. ]*$/,
      "$1",
    )
    .replace(/\s+/g, " ")
    .trim();
  return { original, normalized, language, restaurant, canonical: t };
}
