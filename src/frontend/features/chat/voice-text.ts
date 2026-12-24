import { correctDish, dishTerms } from "../../../shared/constants/dish-terms";

// Whisper can split a single food name into unrelated English words.
// Suggestions are opt-in. Never rewrite a command, quantity or exclusion.
const splitNames = new Map([
  ["बिरियानी", "बिरयानी"],
  ["बिर यानी", "बिरयानी"],
  ["दो सा", "डोसा"],
  ["इड ली", "इडली"],
  ["dose a", "dosa"],
  ["dos a", "dosa"],
  ["beer yanni", "biryani"],
  ["bir yani", "biryani"],
  ["pan ear", "paneer"],
  ["pan near", "paneer"],
  ["gulab jam moon", "gulab jamun"],
  ["id lee", "idli"],
  ["power bhaji", "pav bhaji"],
]);
const protectedWords =
  /\b(?:add|put|buy|order|checkout|cart|pay|yes|confirm|cancel|remove|replace|swap|clear|repeat|kar do|haan|no|not|without|avoid|allerg\w*|bina|nahi|mat|except|exclude|nonveg|non veg)\b|ऑर्डर|जोड़|हटा|नहीं|मत |बिना|हाँ|पुष्टि/i;
export function dishSuggestion(text: string, draft = "") {
  if (protectedWords.test(text) || protectedWords.test(draft)) return;
  // Only consider the dish span of a simple request, never an arbitrary word.
  const prefix =
    text.match(
      /^(?:(?:please|show|me|find|suggest|recommend|i want|i would like|mujhe|bhai|a|an|some|spicy|mild|veg|two|one|ek|do|मुझे|दिखाओ) )+/i,
    )?.[0] ?? "";
  const rest = text.slice(prefix.length);
  const suffix =
    rest.match(
      /(?:\s+(?:under|within|below|up to|for|dikhao|chahiye|please|दिखाओ|चाहिए)(?=\s|[.?!।]|$).*)?[.?!।]*$/i,
    )?.[0] ?? "";
  const heard = rest.slice(0, rest.length - suffix.length).toLowerCase();
  const split = splitNames.get(heard);
  const name = split ?? correctDish(heard);
  if (!name || (!split && !dishTerms.includes(name))) return;
  return { name, text: prefix + name + suffix };
}

const trailing =
  /\b(?:under|below|up to|within|less than|without|no more than|allergic to|avoid|except|and|but|or|actually|instead|make it|i want|show me|add|remove|replace|for|bina|aur|lekin|mujhe|kuch|budget of)$|(?:^|\s)(?:बिना|और|लेकिन|मुझे|कुछ|से कम में|बजट|के लिए|की जगह)$/i;
export function incomplete(text: string) {
  return (
    /(?:…|\.{3}|[-–—])$/.test(text.trim()) ||
    /^(?:please )?(?:i want to )?order[.,!? ]*$/i.test(text.trim()) ||
    trailing.test(text.trim().replace(/[.,!?।]+$/, ""))
  );
}
export function appendSpeech(draft: string, transcript: string) {
  const before = draft.trim();
  const after = transcript.trim();
  if (!after) return draft;
  return [incomplete(before) ? before.replace(/[.,!?।…]+$/, "") : before, after]
    .filter(Boolean)
    .join(" ");
}

// Format for the device voice only. Preserve the visible message and all figures.
export function spokenText(text: string, hi: boolean) {
  return text
    .replace(
      /₹\s*(\d+(?:,\d+)*(?:\.\d+)?)/g,
      (_, n: string) => n.replaceAll(",", "") + (hi ? " रुपये" : " rupees"),
    )
    .replace(/(\d+(?:\.\d+)?)\s*\/\s*5\b/g, hi ? "5 में से $1" : "$1 out of 5")
    .replace(
      /(\d+)\s*×\s*/g,
      (_, n: string) =>
        n + (hi ? " प्लेट " : n === "1" ? " portion of " : " portions of "),
    )
    .replace(
      /\bETA\b/g,
      hi ? "डिलीवरी का अनुमानित समय" : "estimated delivery time",
    )
    .replace(/\b1 min\b/gi, hi ? "1 मिनट" : "1 minute")
    .replace(/\bmins?\b/gi, hi ? "मिनट" : "minutes")
    .replace(
      /\b(\d+)\s*[–-]\s*(\d+)\s+(minutes|मिनट)/g,
      hi ? "$1 से $2 $3" : "$1 to $2 $3",
    )
    .replace(/\s*[·|•]\s*/g, ", ")
    .replace(/\s+[—–]\s+/g, ", ")
    .replace(/[*_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
