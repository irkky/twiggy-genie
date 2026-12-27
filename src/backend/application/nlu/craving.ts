import type { Craving } from "../../../shared/constants/recommendations";
import type { Parsed } from "./parse";

const cues: [Craving, RegExp][] = [
  [
    "tangy",
    /\b(?:chatp[au]t[aiye]+|khatta meetha|tangy|zesty)\b|चटपट[ाीे]|खट्टा मीठा/,
  ],
  [
    "hearty",
    /\b(?:pet bhar\w*|bahu?t bhook\w*|starving|ravenous|(?:ful)?fill (?:my|our|the) (?:stomach|belly)|fill me up|famished|hearty|filling)\b|पेट भर|बहुत भूख/,
  ],
  [
    "comfort",
    /\b(?:comfort(?:ing)?|long day|rough day|bad day|reminds? me of home|lift my spirits|warming|mood off|thak (?:gaya|gayi)|ghar (?:jaisa|ka)|homestyle|homesick)\b|घर (?:जैसा|का)|मूड खराब|थक ग[यई]/,
  ],
  [
    "value",
    /\b(?:pocket friendly|on a budget|tight budget|low on cash|paise kam|budget friendly|affordable|inexpensive|broke)\b|पैसे कम|कम बजट/,
  ],
  [
    "quick",
    /\b(?:in a hurry|quick bite|in a rush|jaldi (?:se|chahiye)|short on time)\b|जल्दी चाहिए/,
  ],
  ["treat", /\b(?:sweet tooth|treat myself|kuch meetha|mithai)\b|कुछ मीठा/],
  [
    "ideas",
    /\b(?:what['’]s good(?: here)?|hungry(?! for )|bhook\w*|kuch (?:ac+ha|badhiya|badiya|mast)|kya khaa?u?n?|what (?:can|could) i eat)\b|भूख|कुछ अच्छा|क्या खाऊँ/,
  ],
];

export function canRecommend(p: Parsed) {
  return (
    (p.primary === "unknown" || p.primary === "search") &&
    !p.entities.dish &&
    !p.entities.cuisine &&
    !p.restaurant &&
    !p.reference &&
    !p.rank &&
    !p.action.quantity &&
    !p.action.edit &&
    !p.limits.servingCounts.length &&
    !p.limits.removeBudget &&
    !p.limits.removeTime &&
    !/\b(?:add|buy|order|replace|remove|clear|confirm|checkout|cancel|swap|cart|never|don't|not|nahi|mat)\b|नहीं|मत |ऑर्डर/.test(
      p.canonical,
    )
  );
}
export function cravingFor(p: Parsed): Craving | undefined {
  if (!canRecommend(p)) return;
  const text = p.normalized.toLowerCase();
  return cues.find(([, pattern]) => pattern.test(text))?.[0];
}
