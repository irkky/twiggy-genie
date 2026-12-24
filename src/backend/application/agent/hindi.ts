import type { Message } from "../../../shared/types/message";
import type { State } from "./agent-types";
import { ranking } from "./dialogue";

export { hindiRequest } from "../nlu/hindi";
const status: Record<string, string> = {
  PLACED: "दर्ज हो गया है",
  ACCEPTED: "स्वीकार हो गया है",
  PREPARING: "तैयार हो रहा है",
  OUT_FOR_DELIVERY: "डिलीवरी के लिए निकल गया है",
  DELIVERED: "पहुँच गया है",
  CANCELLED: "रद्द हो गया है",
};
export function hindiReply(msg: Message, s: State, request: string) {
  const { text, phase, preview: c, order, foods } = msg;
  if (
    s.awaiting &&
    (phase === "clarify" || phase === "resume" || text.includes("plan for "))
  )
    return {
      budget: "कितने रुपये तक का बजट है?",
      delivery: "कितने मिनट में डिलीवरी चाहिए?",
      spice: "हल्का या तीखा खाना चाहिए?",
      diet: "खाने की कौन सी पसंद रखूँ?",
      quantity: "कितनी प्लेट चाहिए?",
      dish: "कौन सा व्यंजन चाहिए?",
      allergen: "किस एलर्जेन से बचना है?",
    }[s.awaiting.kind];
  if (phase === "sequence" || phase === "partial") return text;
  if (phase === "resume")
    return foods?.length
      ? "ये आपके पहले वाले विकल्प हैं। कौन सा पसंद है?"
      : "पिछली खोज की शर्तें वापस लागू हैं। क्या ढूँढूँ?";
  if (text.includes("removed the spice"))
    return "तीखेपन की पसंद हटा दी है। बाकी शर्तें वही हैं।";
  if (text.includes("plan for ") && s.servings)
    return s.servings + " लोगों के लिए कितनी प्लेट चाहिए?";
  if (text.includes("no recent search"))
    return "कोई हाल की खोज नहीं मिली। क्या ढूँढूँ?";
  if (text.includes("conflicts with your"))
    return "यह आपकी खाने की शर्तों से मेल नहीं खाता। क्या कोई और विकल्प ढूँढूँ?";
  if (text.includes("cleared that search limit"))
    return "खोज की सीमा हटा दी है। बाकी पसंद लागू हैं।";
  if (text.includes("choice has changed"))
    return "यह विकल्प बदल गया है। कृपया नए विकल्प माँगें।";
  if (phase === "capability")
    return "कार्ट में सामान बदल सकते हैं। ऑर्डर रद्द करने का विकल्प ऑर्डर पेज पर देखें। मैंने कुछ नहीं बदला।";
  if (phase === "blocked")
    return "यह अनुरोध पूरा नहीं हो पाया। कृपया अपना कार्ट और ऑर्डर जाँचें।";
  if (phase === "again" && c)
    return (
      "कुल ₹" +
      c.total +
      " है। ₹2,000 से ज़्यादा के ऑर्डर के लिए दोबारा पुष्टि करें। क्या आप सहमत हैं?"
    );
  if (phase === "confirm" && c)
    return (
      (/review the cart you have now/.test(text)
        ? "यह आपका मौजूदा कार्ट है। "
        : "") +
      c.items.map((x) => x.quantity + " × " + x.name).join(", ") +
      " — " +
      c.items[0].restaurant +
      "। कुल ₹" +
      c.total +
      "। डिलीवरी लगभग " +
      c.eta +
      " मिनट में। " +
      (c.total > c.budget ? "यह आपके तय बजट से ज़्यादा है। " : "") +
      "क्या मैं ऑर्डर कर दूँ?"
    );
  if (order)
    return (
      "आपका ऑर्डर " +
      (status[order.status] ?? order.status) +
      "। कुल ₹" +
      order.summary.total +
      "।"
    );
  if (/discarded cart/.test(text))
    return "अभी आपका कार्ट खाली है। पुराना कार्ट वापस नहीं ला सकता। आप अपना पिछला ऑर्डर देख सकते हैं।";
  if (/cart is empty/i.test(text)) return "आपका कार्ट खाली है। क्या खाना चाहेंगे?";
  if (/^Removed /.test(text)) return "कार्ट से हटा दिया।";
  if (/^How many|leave no servings/.test(text))
    return "कितनी मात्रा चाहिए? 1 से 99 के बीच बताइए।";
  if (/^What would you like instead/.test(text)) return "इसकी जगह क्या लेंगे?";
  if (/no orders|past orders|no previous|completed personal order/i.test(text))
    return "अभी कोई पिछला ऑर्डर नहीं मिला।";
  if (/haven’t placed|haven’t changed|left your cart/.test(text))
    return "ठीक है, मैंने कोई बदलाव नहीं किया।";
  if (/^(Hi!|Namaste!)/.test(text))
    return "नमस्ते! आज क्या खाने का मन है? आप अपना बजट और पसंद भी बता सकते हैं।";
  if (/^(thanks|thank you)/i.test(request)) return "आपका स्वागत है!";
  if (/cross-contact/.test(text))
    return (
      text
        .split(" I can’t verify")[0]
        .replaceAll(" from ", " — ")
        .replaceAll(" lists ", " में दर्ज सामग्री — ")
        .replaceAll(" has no listed allergens", " के लिए कोई एलर्जेन दर्ज नहीं है") +
      " रसोई में अन्य सामग्री के संपर्क की पुष्टि नहीं कर सकता।"
    );
  if (c && /^You have/.test(text))
    return (
      "कार्ट में " +
      c.items.map((x) => x.quantity + " × " + x.name).join(", ") +
      " है। कुल ₹" +
      c.total +
      "। डिलीवरी लगभग " +
      c.eta +
      " मिनट में।"
    );
  if (phase !== "alternative" && /exceed|above your/.test(text))
    return "यह आपके बजट से ज़्यादा है। क्या मात्रा घटाएँ?";
  if (/same restaurant/.test(text))
    return "कार्ट में दूसरे रेस्टोरेंट का खाना है। उसी रेस्टोरेंट के विकल्प दिखाऊँ?";
  if (/food preferences|current preferences/.test(text) && c)
    return "कार्ट की कोई चीज़ आपकी पसंद या डिलीवरी समय से मेल नहीं खाती। कृपया कार्ट जाँचें।";
  if (phase === "alternative")
    return (
      (/closed/.test(text)
        ? "अभी ये रेस्टोरेंट बंद हैं।"
        : /allergen/.test(text)
          ? "एलर्जेन की शर्त पर कोई विकल्प पक्का नहीं कर सका।"
          : /remaining budget/.test(text)
            ? "मिलते हुए विकल्प बचे हुए बजट से महँगे हैं।"
            : /take longer/.test(text)
              ? "डिलीवरी में ज़्यादा समय लगेगा।"
              : /dietary preference/.test(text)
                ? "ये विकल्प आपकी खान-पान की पसंद से मेल नहीं खाते।"
                : /run out/.test(text)
                  ? "इन शर्तों पर और विकल्प नहीं मिले।"
                  : /cheaper than/.test(text)
                    ? "इससे सस्ता विकल्प नहीं मिला।"
                    : "आपकी शर्तों से मेल खाता विकल्प नहीं मिला।") +
      (foods?.length ? " ये दूसरे विकल्प कैसे हैं?" : " क्या बजट या समय बदलना चाहेंगे?")
    );
  if (foods?.length) {
    const d = foods[0];
    const q = s.qty ?? 1;
    return (
      (foods.length === 1 ? "एक विकल्प है" : "मेरी पसंद है") +
      " " +
      (q > 1 ? q + " × " : "") +
      d.name +
      " — " +
      d.restaurant +
      "। कीमत ₹" +
      d.price * q +
      "। लगभग " +
      d.eta +
      " मिनट में डिलीवरी। रेटिंग " +
      d.rating.toFixed(1) +
      "/5। " +
      (foods.length > 1 ? "कौन सा लेंगे?" : "इसे कार्ट में जोड़ूँ?")
    );
  }
  if (/tie for/.test(text))
    return (
      "इन विकल्पों का नतीजा बराबर है। " +
      localDetails(text.split("options shown. ")[1] ?? "")
    );
  const d = s.options?.find((x) => x.id === s.focus);
  if (
    d &&
    /spice level|rated|That’s |You picked|I’d pick|only one item/.test(text)
  ) {
    const rank = ranking(request.toLowerCase());
    return (
      (rank?.field === "price"
        ? (rank.direction === 1 ? "सबसे सस्ता" : "सबसे महँगा") + " विकल्प है "
        : "") +
      d.name +
      " — " +
      d.restaurant +
      "। कीमत ₹" +
      d.price * (s.qty ?? 1) +
      "। डिलीवरी " +
      d.eta +
      " मिनट में। रेटिंग " +
      d.rating +
      "/5। तीखापन " +
      d.spice_level +
      "/5।"
    );
  }
  if (/listed as/.test(text))
    return localDetails(text)
      .replace(" is listed as non-vegetarian", " मांसाहारी है")
      .replace(" is listed as vegetarian", " शाकाहारी है")
      .replace(" is listed as containing egg", " में अंडा है")
      .replace(" and Jain-friendly.", " और जैन अनुकूल है।")
      .replace(
        ". It isn’t marked Jain-friendly.",
        "। इसे जैन अनुकूल नहीं बताया गया है।",
      );
  if (/rated .*\/5/.test(text)) return localDetails(text);
  if (/reset the search/.test(text))
    return "खोज फिर से शुरू की है। आपकी खान-पान की पाबंदियाँ और कार्ट सुरक्षित हैं।";
  if (/Which dish|first or|Which of/.test(text))
    return "कौन सा विकल्प चाहिए? उसका नाम या नंबर बताइए।";
  if (/quantity between/.test(text)) return "कृपया 1 से 99 के बीच मात्रा चुनें।";
  if (/group host/.test(text))
    return "ग्रुप का होस्ट कार्ट लॉक करके ऑर्डर की पुष्टि कर सकता है।";
  if (/help|I can find/.test(text))
    return "मैं खाना खोज सकता हूँ, कीमत और डिलीवरी समय की तुलना कर सकता हूँ और आपका कार्ट दिखा सकता हूँ।";
  return "कृपया बताइए कि आप क्या खाना चाहते हैं, या कार्ट में क्या बदलना चाहते हैं।";
}
function localDetails(text: string) {
  return text
    .replaceAll(" from ", " — ")
    .replaceAll(" for ₹", " ₹")
    .replaceAll(" (about ", " (लगभग ")
    .replaceAll(" min)", " मिनट)")
    .replaceAll(", rated ", ", रेटिंग ")
    .replaceAll(" and ", " और ");
}
