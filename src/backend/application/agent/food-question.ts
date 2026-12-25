import { prepare } from "../nlu/normalize";
import { ordinal } from "../nlu/dialogue";
import { guide } from "./food-guide";
import { localize } from "./conversational-replies";
import type { Language } from "./wording";
import type { State } from "./state";

const entries = {
  ...guide,
  Dosa: [
    "a thin, crisp griddle crepe made from fermented rice and urad dal batter",
    "चावल और उड़द दाल का खमीरी घोल तवे पर पतला फैलाकर सेंका जाता है",
    guide["Masala Dosa"][2],
  ],
  Idli: [
    "soft steamed cakes made from fermented rice and urad dal batter",
    "चावल और उड़द के खमीरी घोल से भाप में बनी नरम टिकियाँ",
    guide["Idli Sambar"][2],
  ],
  Biryani: [
    "aromatic rice cooked with spices and vegetables, eggs or meat",
    "मसालों और सब्ज़ी, अंडे या मांस के साथ पके खुशबूदार चावल",
    guide["Veg Dum Biryani"][2],
  ],
} as typeof guide;
const names = Object.keys(entries).sort((a, b) => b.length - a.length);
const patterns = new RegExp("\\b(?:" + names.join("|") + ")\\b", "gi");
function match(text: string) {
  return Array.from(
    new Set(
      (text.match(patterns) ?? []).map((x) =>
        names.find((k) => k.toLowerCase() === x.toLowerCase())!,
      ),
    ),
  );
}
export function foodQuestion(
  text: string,
  s: State,
  lang: Language,
  proposed: boolean,
) {
  if (
    !proposed &&
    !/\b(?:ingredients?|made (?:with|of|from)|made[?!. ]*$|how (?:do you (?:make|cook)|is .+ prepared)|recipes?|taste(?:s)? like|how does .+ taste|difference between|differ from|kya (?:hota|padta|dalta|lagta)|kaise (?:banti|banta|bante)|kis se|kisse|swad|swaad)\b|कैसे बन|किससे|किस से|क्या (?:डाल|होता|पड़)|सामग्री|स्वाद|क्या अंतर/i.test(
      text,
    )
  )
    return;
  const t = prepare(text).canonical;
  const tr = localize(lang);
  const index = ordinal(t);
  const selected =
    index != null
      ? s.options?.[index]
      : (s.options?.find((x) => x.id === s.focus) ??
        (s.options?.length === 1 ? s.options[0] : undefined));
  let dishes = match(text);
  if (!dishes.length) dishes = match(t);
  const reference =
    /\b(it|that|this|one|isme|usme|iski|iska|first|second|third|wala)\b|इस|उस|पहले|दूसरे/i.test(
      text,
    );
  if (index != null && !selected)
    return {
      topic: "clarify",
      reply: tr(
        "Which listing do you mean?",
        "कौन सा विकल्प?",
        "Kaunsa option?",
      ),
    };
  if (!dishes.length && selected && reference) dishes = match(selected.name);
  const caution = tr(
    "Recipes vary. I can’t verify a restaurant’s ingredients or cross-contact.",
    "रेसिपी अलग हो सकती है। रेस्टोरेंट की पूरी सामग्री या एलर्जेन के संपर्क की पुष्टि नहीं है।",
    "Recipe alag ho sakti hai. Restaurant ke exact ingredients ya cross-contact verify nahi kar sakta.",
  );
  if (/allerg|safe|free of|contain|एलर्जी|सुरक्षित/i.test(text)) {
    const item =
      selected &&
      reference &&
      (!dishes.length || dishes.some((d) => selected.name.includes(d)))
        ? selected
        : undefined;
    return {
      topic: "ingredients",
      reply:
        (item
          ? item.name +
            " · " +
            tr("Listed allergens", "दर्ज एलर्जेन", "Listed allergens") +
            " · " +
            (item.allergens.join(", ") ||
              tr("none listed", "कुछ दर्ज नहीं", "koi listed nahi")) +
            ". "
          : "") + caution,
    };
  }
  if (
    !dishes.length ||
    dishes.length > 2 ||
    (dishes.length === 1 && /difference between|differ from|अंतर/i.test(text))
  )
    return {
      topic: "ingredients",
      reply: tr(
        "Which dish do you mean? I can describe common recipes, but I don’t have that exact recipe.",
        "कौन सी डिश? मैं आम रेसिपी बता सकता हूँ।",
        "Kaunsi dish? Main common recipe bata sakta hoon.",
      ),
    };
  return {
    topic: "ingredients",
    reply:
      tr("Typically, ", "आम तौर पर ", "Aam taur par ") +
      dishes
        .map(
          (name) =>
            name +
            " — " +
            entries[name][lang === "hi" ? 1 : 0] +
            (lang === "hi" ? "।" : "."),
        )
        .join(" ") +
      " " +
      caution,
    guideSources: dishes.map((name) => ({ name, url: entries[name][2] })),
  };
}
