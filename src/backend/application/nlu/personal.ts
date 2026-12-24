import type { RecommendationStyle } from "../../../shared/constants/recommendations";
import { injection } from "./parse";

export type PersonalRequest =
  | "preferences"
  | "remember"
  | "forget"
  | "summary"
  | "last"
  | RecommendationStyle;
// Closed, read-only phrases. Pass any supported trailing limits through normal NLU.
const requests: [PersonalRequest, RegExp][] = [
  [
    "preferences",
    /^(?:what are my preferences|what do you remember about me|what do i like|meri pasand kya hai|मेरी पसंद क्या है)$/,
  ],
  [
    "forget",
    /^(?:forget my (?:taste|chat preferences)|clear my chat preferences|मेरी चैट पसंद भूल जाओ)$/,
  ],
  [
    "summary",
    /^(?:what do i (?:usually|often) (?:order|eat)|what are my favou?rites|mera usual kya hai|main aksar kya (?:khata|khati) hoon|मैं अक्सर क्या (?:खाता|खाती) हूँ)$/,
  ],
  [
    "last",
    /^(?:what did i (?:order|eat) last time|what was my last (?:meal|order)|last time kya (?:order kiya|khaya) tha|पिछली बार मैंने क्या (?:खाया|ऑर्डर किया) था)$/,
  ],
  [
    "new",
    /^(?:(?:show me |suggest |try )?something (?:new|different)(?: from my usual)?|kuch (?:naya|alag)(?: dikhao)?|कुछ नया दिखाओ)$/,
  ],
  [
    "similar",
    /^(?:(?:suggest |show me )?(?:something )?similar to my (?:last order|usual)|last order jaisa kuch dikhao|पिछले ऑर्डर जैसा कुछ दिखाओ)$/,
  ],
  [
    "favourites",
    /^(?:(?:show|find)(?: me)? my favou?rites|my favou?rite dishes|मेरे पसंदीदा व्यंजन दिखाओ)$/,
  ],
  [
    "personal",
    /^(?:(?:suggest|recommend|show me) (?:something|food|dishes)(?: (?:based on my (?:taste|preferences|past orders)|for me|i might like|within my budget))?|what should i eat(?: today)?|what would you recommend|what should i eat in this weather|suggest something (?:for|based on) (?:this|the|today[’']s) weather|मौसम के हिसाब से कुछ सुझाओ|(?:mujhe )?meri pasand ka kuch (?:dikhao|batao|suggest karo)|मेरी पसंद का कुछ (?:दिखाओ|सुझाओ)|आज क्या खाऊँ)$/,
  ],
];
export function isMemory(kind: PersonalRequest) {
  return (
    kind === "summary" ||
    kind === "last" ||
    kind === "preferences" ||
    kind === "remember" ||
    kind === "forget"
  );
}
export function personalRequest(raw: string) {
  if (injection.test(raw)) return;
  const text = raw
    .toLowerCase()
    .trim()
    .replace(/[?!.। ]+$/, "")
    .replace(/\s+/g, " ");
  const spice = text.match(
    /^(?:mujhe (spicy|mild|teekha|halka)(?: khana)? pasand hai|मुझे (तीखा|हल्का)(?: खाना)? पसंद है)$/,
  );
  const like = spice
    ? /spicy|teekha|तीखा/.test(text)
      ? "spicy"
      : "mild"
    : text.match(
        /^(?:remember (?:that )?)?i (?:like|love|prefer) (mild|spicy|south indian|north indian|chinese|street food|healthy|seafood|desserts|biryani)(?: food)?$/,
      )?.[1];
  if (like)
    return { kind: "remember" as const, query: "show my last order", like };
  const suffix =
    text.match(
      /(?: (?:under|below|within|up to) (?:₹ ?|rs\.? ?)?\d+(?: minutes?| mins?)?| (?:no|without) (?:peanuts?|tree nuts?|gluten|dairy|milk|eggs?|soy|shellfish)| (?:veg|vegetarian|jain|mild|spicy) only)+$/,
    )?.[0] ?? "";
  const head = text.slice(0, text.length - suffix.length);
  for (const [kind, pattern] of requests)
    if (pattern.test(head)) {
      if (isMemory(kind))
        return suffix ? undefined : { kind, query: "show my last order" };
      return { kind, query: "suggest food" + suffix };
    }
}
