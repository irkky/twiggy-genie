import type { Message } from "../../../shared/types/message";
import type { Food } from "../../../shared/types/food";
import type { State } from "./state";
import { conversationWord, type Language } from "./wording";
import type { Proposal } from "../nlu/proposal";

import { deliverySeconds } from "../../../shared/constants/order";

export function localize(lang: Language) {
  return (en: string, hi: string, mix: string) =>
    lang === "hi" ? hi : lang === "hinglish" ? mix : en;
}

export function conversationTopic(text: string, hint?: Proposal) {
  if (
    /\b(?:diabet\w*|pregnan\w*|medical advice|blood sugar|kidney disease|hypertension)\b|मधुमेह|डायबिटीज|ब्लड शुगर/i.test(
      text,
    )
  )
    return "health";
  if (
    /\b(?:llm|language model|predefined|chatgpt|are you (?:an? )?(?:bot|ai))\b/i.test(
      text,
    )
  )
    return "about";
  if (
    /\b(?:frustrat\w*|rubbish|useless|dumb\w*|not placing|not listening|pagal|smajh nahi|samajh nahi|didn't add\w*|not added)\b|पागल|दिमाग खराब|नहीं समझ|नहीं हुआ है/i.test(
      text,
    )
  )
    return "complaint";
  if (
    /^(?:bye|goodbye|see (?:you|ya)(?: later)?|alvida|बाय|अलविदा)[.! ।]*$/i.test(
      text,
    )
  )
    return "farewell";
  if (
    /^(?:how (?:are you|is it going)|how's it going|(?:aap )?kaise (?:ho|hai|hain)|(?:आप )?कैसे (?:हो|हैं))[?!. ।]*$/i.test(
      text,
    )
  )
    return "greeting";
  if (
    /\b(?:president|prime minister|stock market|football score)\b/i.test(text)
  )
    return "outside";
  if (
    hint &&
    ["greeting", "farewell", "help", "complaint", "outside", "health"].includes(
      hint.intent,
    )
  )
    return hint.intent;
}

export function social(topic: string, lang: Language, state: State) {
  const tr = localize(lang);
  switch (topic) {
    case "about":
      return tr(
        "I use Groq for language when available and local rules to check menu items and orders.",
        "मैं भाषा समझने के लिए उपलब्ध होने पर Groq और मेन्यू व ऑर्डर की जाँच के लिए स्थानीय नियम इस्तेमाल करता हूँ।",
        "Language ke liye Groq available ho toh use karta hoon. Menu aur orders local rules se check hote hain.",
      );
    case "health":
      return tr(
        "I can’t tell whether a dish suits your medical needs. I don’t have verified nutrition data. Please check with a healthcare professional. I can filter by listed allergens or dietary preferences.",
        "मेरे पास पोषण की सत्यापित जानकारी नहीं है। अपनी सेहत के लिए क्या खाना सही है, इसके लिए डॉक्टर से पूछें। मैं आपकी खाने की पसंद के अनुसार विकल्प दिखा सकता हूँ।",
        "Verified nutrition data nahi hai. Apni health ke liye kya sahi hai, doctor se poochhein. Main food preferences ke hisaab se options dikha sakta hoon.",
      );
    case "farewell":
      return tr("See you next time!", "फिर मिलेंगे!", "Phir milenge!");
    case "greeting":
      return tr(
        "I’m doing well, thanks! What are you in the mood for?",
        "मैं बढ़िया हूँ! आज क्या खाने का मन है?",
        "Main badhiya hoon! Aaj kya khane ka mann hai?",
      );
    case "complaint": {
      const focus =
        state.options?.find((x) => x.id === state.focus) ??
        (state.options?.length === 1 ? state.options[0] : undefined);
      const target = focus
        ? (state.qty ?? 1) + " × " + focus.name + " · " + focus.restaurant
        : "";
      return (
        tr(
          "Sorry for the mix-up. I haven’t changed your cart this turn. ",
          "माफ़ कीजिए। इस बार मैंने कार्ट में कोई बदलाव नहीं किया। ",
          "Sorry, is baar cart mein koi change nahi kiya. ",
        ) +
        (target
          ? tr(
              "Should I check your cart for " + target + "?",
              target + " के लिए कार्ट देखूँ?",
              target + " ke liye cart check karun?",
            )
          : tr(
              "Would you like me to check your cart or revisit the choices?",
              "कार्ट देखूँ या पिछले विकल्प दिखाऊँ?",
              "Cart check karun ya pichhle options dikhaun?",
            ))
      );
    }
    default:
      return tr(
        "I can help with food, your cart and delivery updates. What would you like to check?",
        "मैं खाने, कार्ट और डिलीवरी के बारे में मदद कर सकता हूँ। क्या देखना चाहेंगे?",
        "Main food, cart aur delivery mein help kar sakta hoon. Kya check karein?",
      );
  }
}

export function orderAnswer(msg: Message, lang: Language, history: boolean) {
  const o = msg.order;
  if (!o) return;
  const tr = localize(lang);
  if (history) {
    const items = o.summary.items
      .map((d) => d.quantity + " × " + d.name)
      .join(", ");
    msg.text =
      tr(
        "Your last order included ",
        "आपके पिछले ऑर्डर में था ",
        "Aapke last order mein tha ",
      ) +
      items +
      " · " +
      o.summary.items[0]?.restaurant +
      " · ₹" +
      o.summary.total +
      ". " +
      (lang === "hi" ? "स्थिति" : "Status") +
      " · " +
      o.status.toLowerCase().replaceAll("_", " ") +
      ".";
  } else if (o.status !== "DELIVERED" && o.status !== "CANCELLED") {
    const remaining = Math.max(
      0,
      Math.ceil((Date.parse(o.created) - Date.now()) / 1000 + deliverySeconds),
    );
    if (remaining)
      msg.text +=
        " " +
        tr(
          "Simulated arrival in about " + remaining + " seconds.",
          "डेमो डिलीवरी लगभग " + remaining + " सेकंड में होगी।",
          "Demo delivery mein kareeb " + remaining + " seconds baaki hain.",
        );
  }
}

export type ReplyBrief = {
  request: string;
  reasons: string[];
  constraints: { spice?: number; maxMinutes?: number; budget?: number };
  language: Language;
  tone: Proposal["tone"];
  goal: string;
  slots: string[];
  followUp: boolean;
  preference?: string;
  candidates: Pick<
    Food,
    "name" | "restaurant" | "price" | "rating" | "eta" | "spice_level"
  >[];
};
export function replySlots(
  msg: Message,
  state: State,
  lang: Language,
  personal: boolean,
): Record<string, string> {
  const d = msg.foods?.[0];
  if (!d || personal || msg.phase !== "suggest") return { answer: msg.text };
  const q = state.qty ?? 1;
  const pick = (q > 1 ? q + " × " : "") + d.name;
  const facts = localize(lang)(
    d.restaurant +
      " · ₹" +
      d.price * q +
      " · " +
      d.rating +
      "/5 · about " +
      d.eta +
      " min.",
    d.restaurant +
      " · ₹" +
      d.price * q +
      " · " +
      d.rating +
      "/5 · लगभग " +
      d.eta +
      " मिनट।",
    d.restaurant +
      " · ₹" +
      d.price * q +
      " · " +
      d.rating +
      "/5 · kareeb " +
      d.eta +
      " min.",
  );
  return { pick, facts };
}

const English =
  "hello meet eat eating hungry anything hi there hey welcome back glad great nice good morning afternoon evening night thanks thank asking i'm i’m im doing well looking forward let let's let’s see bye goodbye next time soon again take care enjoy meal happy help here here's here’s found pick option choice options choices yours sounds amazing delicious yum yummy tasty tempting perfect quick look try start shall explore more another different check out tell me please know how are things today any thoughts does that work go ahead come around cheers first like instead anyone else leaning towards preference craving match picks mind maybe shortlist interested curious narrow down which one suits mood feel rather something fancy about want compare these both those alternatives other preferences closer lunch dinner breakfast snack suggestion what catches eye".split(
    " ",
  );
const conversational = {
  en: new Set(English),
  hinglish: new Set([
    ...English,
    ..."namaste shukriya dhanyavaad badhiya badiya main hoon hun theek milte hain aapka welcome ye acha achha achhi kaisa kaisi lagega lagegi poochne ka apko aapko kuch aur dekhein bataun dikhaun pasand aaye aaya chalega kya abhi aaj chalo dekho laga lagi aapki lagta lage chahenge yeh karke dekhen bataiye aapne zaroor chaliye hai na phir jaldi maza aayega bye".split(
      " ",
    ),
  ]),
  hi: new Set(
    "नमस्ते नमस्कार धन्यवाद शुक्रिया मैं बढ़िया हूँ हूं हूँ आप कैसे हैं बताइए मन आज फिर मिलेंगे जल्द अलविदा अपना ध्यान रखें खाने के लिए आपका स्वागत है यह ये विकल्प देखिए देखें कैसा लगा क्या आज़माना चाहेंगे कुछ और दिखाऊँ लगता मेरी पसंद बारे में ज़रूर चलिए देखते ठीक अच्छा लगेगा अगली बार आपसे मिलकर खुशी हुई"
      .normalize("NFC")
      .split(" "),
  ),
};
// All externally verifiable facts stay in server-owned slots. Reject the whole
// draft on extra amounts, dish names, claims about actions, or wrong script.
export function renderReply(
  value: string,
  lang: Language,
  slots: Record<string, string> = {},
) {
  const text = value
    .trim()
    .normalize("NFC")
    .replace(/\{facts\}[.।]$/, "{facts}");
  const keys = Object.keys(slots);
  const markers = Array.from(text.matchAll(/\{(\w+)\}/g), (m) => m[1]);
  if (!text || text.length > 280 || keys.join(",") !== markers.join(","))
    return;
  // Keep factual content in complete slots, with room for a short follow-up.
  if (
    keys.includes("facts") &&
    !/^[^{}]*\{pick\}[^{}]*[?!.।]\s+\{facts\}(?:$|\s+[^{}]+\?$)/u.test(text)
  )
    return;
  if (
    keys.includes("answer") &&
    !/\{answer\}(?:$|\s+[^{}]+[?!.।]$)/u.test(text)
  )
    return;
  const rest = text.replace(/\{\w+\}/g, " ").trim();
  if (!/[\p{L}]/u.test(rest) || /[^\p{L}\p{M} ,.?!'’—।-]/u.test(rest)) return;
  const hindi = /[\u0900-\u097f]/.test(rest);
  if ((lang === "hi") !== hindi || (lang === "hi" && /[a-z]/i.test(rest)))
    return;
  if (
    lang === "hinglish" &&
    !/\b(?:aap|kya|chalo|ye|hai|kaisa|kaisi|kuch|aaj|haan|chalega|aur|pasand|karein|karo|chahiye|lenge|ho|batao|yaar|phir|kaise|dikhaun|lagta|rahega|mein)\b/i.test(
      rest,
    )
  )
    return;
  const words =
    rest.toLowerCase().match(/[\p{L}\p{M}]+(?:[’'][\p{L}\p{M}]+)?/gu) ?? [];
  if (
    words.length > 32 ||
    words.some(
      (w) => !conversationWord(w, lang) && !conversational[lang].has(w),
    )
  )
    return;
  return text.replace(/\{(\w+)\}/g, (_, key) => slots[key]);
}

export function repair(
  lang: Language,
  msg: Message,
  cart: import("../../../shared/types/cart").Cart,
  state: State,
) {
  const tr = localize(lang);
  if (state.spiceOffer) {
    return (
      tr("I found ", "मुझे यह डिश मिली है — ", "Ye dish mili hai — ") +
      state.spiceOffer.query +
      ". " +
      tr(
        "Say “yes” to search without the spice filter. Your other limits stay in place.",
        "सिर्फ़ तीखेपन की शर्त हटाकर खोजने के लिए “हाँ” कहें। बाकी शर्तें वही रहेंगी।",
        "Sirf spice filter hataane ke liye “haan” bolo. Baaki limits wahi rahengi.",
      )
    );
  }
  if (msg.phase === "complaint" && cart.items.length) {
    return tr(
      "I haven’t placed a new order. Please check the quantity in Cart before confirming.",
      "नया ऑर्डर नहीं किया है। पुष्टि से पहले कार्ट में मात्रा देख लें।",
      "Naya order place nahi hua. Confirm karne se pehle cart mein quantity check karo.",
    );
  }
  if (msg.foods?.length) {
    const options = msg.foods
      .map(
        (x, i) =>
          i + 1 + ". " + x.name + " · " + x.restaurant + " · ₹" + x.price,
      )
      .join(" / ");
    return (
      tr(
        "Which number? Prices are per portion. ",
        "कौन सा नंबर? कीमत प्रति प्लेट है। ",
        "Kaunsa number? Price per plate hai. ",
      ) + options
    );
  }
  if (
    state.filters?.query &&
    state.filters.min_spice &&
    !state.options?.length &&
    !cart.items.length
  ) {
    return (
      state.filters.query +
      " · " +
      tr(
        "The earlier spice filter still applies. Say “remove spice filter” to clear it before searching again.",
        "तीखेपन की पिछली शर्त अभी भी लागू है। दोबारा खोजने से पहले इसे हटाने के लिए “remove spice filter” कहें।",
        "Pichhla spice filter on hai. Hataane ke liye “remove spice filter” bolo.",
      )
    );
  }
  return tr(
    "Sorry, I’m still missing that. You can pick a dish in Explore or tell me its name and restaurant.",
    "माफ़ कीजिए। डिश और रेस्टोरेंट का नाम बताइए या Explore में चुनिए।",
    "Sorry, dish aur restaurant ka naam batao ya Explore mein chuno.",
  );
}
