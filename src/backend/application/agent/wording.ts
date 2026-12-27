import type { Attribute } from "../../../shared/constants/food-search";
import type { Food } from "../../../shared/types/food";
import type { Craving } from "../../../shared/constants/recommendations";
import { detectLanguage } from "../nlu/normalize";
import { isMemory } from "../nlu/personal";
import { ProviderFailure, type Send } from "../nlu/contract";
import type { Prepared } from "./turn";

export type Language = "en" | "hi" | "hinglish";
export function replyLanguage(text: string, selected?: "en" | "hi"): Language {
  const detected = detectLanguage(text);
  return selected === "hi" || detected === "hi"
    ? "hi"
    : detected === "hi-Latn" || detected === "hinglish"
      ? "hinglish"
      : "en";
}
export function messageLanguage(
  text: string,
  selected?: "hi" | "en",
): Language {
  if (/[\u0900-\u097f]/.test(text)) return "hi";
  if (
    /\b(?:aap|kaise|kar di|kar do|kardo|hai|isme|kisse|banta|banti|rakhna|swad|swaad|karo|karna|mera|mere|wa+l[aei]|p[ae]hl[aie]|d(?:oo|u)sr[aei]|pichh?la|kuchh?|nikaal|nikal|khaali|khali|isko|usse|chahiye|dhundho|khaane|krdo|daal|dijiye|ko|kya|tikha|aur|haan|ji|dikhao|bhai|mujhe|chuno|rha|ek|do plate|ka|ke|ki|mein)\b/i.test(
      text,
    )
  )
    return "hinglish";
  return /[a-z]/i.test(text)
    ? replyLanguage(text)
    : replyLanguage(text, selected);
}
export type WritingBrief = {
  language: Language;
  preference?: Craving;
  attributes?: Attribute[];
  candidates?: Pick<Food, "name" | "price" | "rating" | "eta">[];
  goal: string;
  followUp: boolean;
  tone: "casual" | "neutral";
};
export type Writer = (brief: WritingBrief, send: Send) => Promise<string>;

// Only conversational words around a single server-owned slot. Names, numbers,
// qualifications and commerce actions cannot be supplied by generated prose.
const words = {
  en: "a about am an ready excited thinking give and any are be bite can change craving could do does feel feeling for fancy go going have having how i idea in is it like liking look looks maybe mood now of on one our prefer right shall should some something sound sounds take the think this to today tonight too try trying up us want we what with would you your",
  hinglish:
    "aaj ab abhi aap aapko aapka aapke agar aur batao bhai bologe chale chalein chalega chalegi chalo chahiye dil ek hai hain ho hoga jaaye jaye kaisa kaisi kaise ka ke ki kyon kyun kya khane khaane khana khaana khaayein khayein ko kuch lag raha lagta lagega lagegi le lein lena lenge rahega rahegi try kare karein liye man mann mein mood na pasand phir rahe sahi sa soch sochte toh to tum tumhe tumhara yaar",
  hi: "आज अभी आप आपको आपका आपके अगर और बताइए बताओ चले चलेगा चलेगी चलो चाहेंगे चाहें चाहिए दिल एक है हैं हो होगा जाए जाये कैसा कैसी कैसे क्या का के की क्यों खाने खाना खाएँ खाएं को कुछ लग रहा लगता लगेगा लगेगी लें लेना लेंगे लिए मन में मूड न नज़र पसंद फिर रहे सही सा सोचते तो यह इसे आज़माएँ आज़माना आजमाएँ आजमाना करें देखें रहेगा रहेगी ठीक चाहेंगी लगे चाहोगे",
};
const vocabulary = {
  en: new Set(words.en.split(" ")),
  hinglish: new Set((words.hinglish + " " + words.en).split(" ")),
  hi: new Set(words.hi.normalize("NFC").split(" ")),
};
export function conversationWord(token: string, language: Language) {
  return vocabulary[language].has(token);
}
export function safeInvitation(value: string | undefined, language: Language) {
  const text = value?.trim().normalize("NFC");
  if (
    !text ||
    text.length > 100 ||
    !text.endsWith("?") ||
    text.split("{pick}").length !== 2
  )
    return;
  if (!/(?:^|[ ,])\{pick\}(?=[ ,?])/.test(text)) return;
  const rest = text.replace("{pick}", " ").toLowerCase();
  if (!/^[\p{L}\p{M} ,]+\?$/u.test(rest)) return;
  const tokens = rest.slice(0, -1).trim().split(/[ ,]+/);
  if (
    tokens.length < 2 ||
    tokens.length > 17 ||
    !tokens.every((x) => vocabulary[language].has(x))
  )
    return;
  if (language === "hinglish" && !tokens.some((x) => !vocabulary.en.has(x)))
    return;
  return text;
}

export function suggestionText(
  d: Food,
  quantity: number,
  lang: Language,
  invitation: string,
  reason?: string,
) {
  const pick = (quantity > 1 ? quantity + " × " : "") + d.name;
  const opener = invitation.replace("{pick}", () => pick);
  const price = "₹" + d.price * quantity;
  const rating = d.rating.toFixed(1) + "/5";
  const facts =
    lang === "hi"
      ? d.restaurant +
        " पर इसकी कीमत " +
        price +
        " है। डिलीवरी में करीब " +
        d.eta +
        " मिनट लगेंगे। रेटिंग " +
        rating +
        "।"
      : lang === "hinglish"
        ? d.restaurant +
          " se " +
          price +
          " mein mil jayega. Delivery mein kareeb " +
          d.eta +
          " minute lagenge. Rating " +
          rating +
          "."
        : d.restaurant +
          " has it for " +
          price +
          ". It’s rated " +
          rating +
          " and delivery takes about " +
          d.eta +
          " minutes.";
  return [reason, opener, facts].filter(Boolean).join(" ");
}

export function eligibleForWording({
  adapted,
  turn,
  plan,
  personal,
  previous,
  omitted,
}: Prepared) {
  return (
    !adapted &&
    !plan.reply &&
    !omitted &&
    !previous.pending &&
    !previous.edit &&
    !previous.swap &&
    !turn.action.edit &&
    !turn.rank &&
    !turn.reference &&
    (!turn.fuzzy || !!personal?.retrieval) &&
    turn.validation === "valid" &&
    turn.objectives.length === 1 &&
    (["search", "recommend"].includes(turn.objectives[0].id) ||
      !!personal?.retrieval) &&
    (!personal || !isMemory(personal.kind))
  );
}

// Ask for wording only when interpretation didn't already use the model.
// This runs before opening the conversation transaction and sends no raw chat.
export async function prepareWording(
  prepared: Prepared,
  text: string,
  language: Language,
  write: Writer,
  send: Send,
  foods?: Food[],
) {
  if (!eligibleForWording(prepared)) return;
  const { turn, personal } = prepared;
  if (turn.provider !== "skipped" || turn.invitation) return;
  try {
    turn.invitation = await write(
      {
        language,
        preference: personal?.craving,
        ...(foods
          ? {
              attributes: personal?.retrieval?.tags,
              candidates: foods
                .slice(0, 3)
                .map(({ name, price, rating, eta }) => ({
                  name,
                  price,
                  rating,
                  eta,
                })),
            }
          : {}),
        goal: personal?.kind ?? turn.objectives[0].id,
        followUp: !!prepared.previous.options?.length,
        tone: /\b(bhai|yaar|hey|kuch|wanna)\b/i.test(text)
          ? "casual"
          : "neutral",
      },
      send,
    );
    if (!safeInvitation(turn.invitation, language))
      turn.failure = "invalid response";
  } catch (e) {
    turn.failure =
      e instanceof ProviderFailure ? e.code : "provider unavailable";
  }
}
