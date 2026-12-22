import type { Message } from "../../../shared/types/message";
import type { State } from "./agent-types";
import { ranking } from "./dialogue";

const words: Record<string, string> = {
  "रात के खाने": "dinner",
  "दोपहर के खाने": "lunch",
  नाश्ता: "breakfast",
  सुझाव: "suggest",
  दिखाएं: "show",
  दिखाइये: "show",
  "दिखा दो": "show",
  मदद: "help",
  "सबसे बढ़िया": "highest rated",
  "मसाला डोसा": "masala dosa",
  "मैसूर मसाला डोसा": "mysore masala dosa",
  डोसा: "dosa",
  दोसा: "dosa",
  इडली: "idli",
  बिरयानी: "biryani",
  पनीर: "paneer",
  "कड़ाही पनीर": "kadai paneer",
  "कढ़ाई पनीर": "kadai paneer",
  चिकन: "chicken",
  "बटर चिकन": "butter chicken",
  "पनीर बटर मसाला": "paneer butter masala",
  "दाल मखनी": "dal makhani",
  चावल: "rice",
  "जीरा राइस": "jeera rice",
  खिचड़ी: "khichdi",
  थाली: "thali",
  पराठा: "paratha",
  "पाव भाजी": "pav bhaji",
  समोसा: "samosa",
  पिज्जा: "pizza",
  पिज़्ज़ा: "pizza",
  बर्गर: "burger",
  नूडल्स: "noodles",
  "छोले भटूरे": "chole bhature",
  सलाद: "salad",
  मिठाई: "dessert",
  मीठा: "dessert",
  "गुलाब जामुन": "gulab jamun",
  रसमलाई: "rasmalai",
  कॉफी: "coffee",
  शाकाहारी: "vegetarian",
  वेज: "veg",
  जैन: "jain",
  तीखा: "spicy",
  तीखी: "spicy",
  मसालेदार: "spicy",
  "कम तीखा": "mild",
  हल्का: "mild",
  हल्की: "mild",
  बिना: "without",
  मूंगफली: "peanut",
  मूँगफली: "peanut",
  दूध: "milk",
  अंडा: "egg",
  अंडे: "eggs",
  ग्लूटेन: "gluten",
  सोया: "soy",
  एलर्जी: "allergy",
  "सबसे सस्ता": "cheapest",
  "सबसे सस्ती": "cheapest",
  "सबसे सस्ते": "cheapest",
  "सबसे महंगा": "most expensive",
  "सबसे महँगा": "most expensive",
  "सबसे महंगी": "most expensive",
  महंगा: "more expensive",
  सस्ता: "cheaper",
  सस्ती: "cheaper",
  "सबसे जल्दी": "fastest",
  जल्दी: "faster",
  "सबसे अच्छी रेटिंग": "highest rated",
  "सबसे तीखा": "spiciest",
  "और विकल्प": "more options",
  "कुछ और": "something else",
  "और दिखाओ": "show more",
  पहला: "first",
  पहले: "first",
  दूसरा: "second",
  दूसरे: "second",
  तीसरा: "third",
  तीसरे: "third",
  वाला: "one",
  मिनट: "minutes",
  एक: "one",
  "दो प्लेट": "two",
  तीन: "three",
  चार: "four",
  पांच: "five",
  पाँच: "five",
  दिखाओ: "show",
  दिखाइए: "show",
  बताओ: "show",
  सुझाओ: "suggest",
  चाहिए: "show",
  मुझे: " ",
  खाना: "food",
  कुछ: "something",
  "ऑर्डर करो": "order",
  "ऑर्डर कर दो": "order",
  जोड़ो: "add",
  "जोड़ दो": "add",
  "डाल दो": "add",
  "कार्ट में": " ",
  मेन्यू: "menu",
};
const token = new RegExp(
  Object.keys(words)
    .sort((a, b) => b.length - a.length)
    .join("|"),
  "gu",
);

// Translate search slots only. Approval and destructive actions must match a whole turn.
export function hindiRequest(raw: string) {
  const t = raw
    .trim()
    .replace(/[०-९]/g, (n) => String(n.charCodeAt(0) - 2406))
    .replace(/[।.!?]+$/, "")
    .trim();
  if (!/[\u0900-\u097f]/.test(t)) return raw;
  if (/^(हाँ|हां|जी हाँ|जी हां|हाँ,? ऑर्डर कर दो|ऑर्डर पक्का करो)$/.test(t))
    return "yes";
  if (
    /^(नहीं|नही|रुको|मत करो)$/.test(t) ||
    /मत (?:करो|करना|जोड़|ऑर्डर)|नहीं करना|नहीं करो/.test(t)
  )
    return "no";
  if (/नहीं|नही|मत /.test(t) && /ऑर्डर|जोड़|पहला|दूसरा|तीसरा|डाल दो/.test(t))
    return "no";
  if (/^(नमस्ते|हेलो|हैलो|नमस्कार|हाय)( जीनी)?$/.test(t)) return "hello";
  if (/धन्यवाद|शुक्रिया/.test(t)) return "thanks";
  if (/^(मेरा )?कार्ट खाली (करो|कर दो)$/.test(t)) return "clear cart";
  if (/^(मेरा )?ऑर्डर (रद्द|कैंसिल) (करो|कर दो)$/.test(t)) return "cancel my order";
  if (/रोज़? का खाना|हमेशा वाला/.test(t)) return "my usual";
  if (/^(?:इसे )?(?:कार्ट से )?हटा (?:दो|दीजिए)$/.test(t)) return "remove it";
  if (/कहाँ|कहां|स्टेटस/.test(t)) return "track my order";
  if (/पिछला ऑर्डर|पिछले ऑर्डर/.test(t)) return "show my last order";
  if (/चेकआउट|चेक आउट|ऑर्डर की पुष्टि|ऑर्डर कन्फर्म|^ऑर्डर (करो|कर दो)$/.test(t))
    return "checkout";
  if (/कार्ट|टोकरी/.test(t) && !/जोड़|डाल/.test(t))
    return /पिछल/.test(t) ? "show previous cart" : "show cart";
  if (/^(इसे|वही|ये|यह)( कार्ट में)? (जोड़ो|जोड़ दो|डाल दो|ऑर्डर करो)$/.test(t))
    return "add that";
  if (/^(इसे |मात्रा )?(दो|तीन|चार|\d+) कर दो$/.test(t))
    return (
      "make it " +
      t
        .replace(/इसे |मात्रा | कर दो/g, "")
        .replace("दो", "2")
        .replace("तीन", "3")
        .replace("चार", "4")
    );
  if (/और नहीं|ऑर्डर नहीं|नहीं चाहिए.*ऑर्डर/.test(t)) return "no";
  const mapped = t
    .replace(/₹/g, "")
    .replace(/(एक|दो|तीन|चार|पाँच|पांच|छह|सात|आठ|नौ) सौ/g, (_, n) =>
      String(
        ["", "एक", "दो", "तीन", "चार", "पांच", "छह", "सात", "आठ", "नौ"].indexOf(
          n.replace("पाँच", "पांच"),
        ) * 100,
      ),
    )
    .replace(/(\d+)\s*मिनट(?: के अंदर| के भीतर| में)?/g, "$1 minutes ")
    .replace(/(मूंगफली|मूँगफली|दूध|अंडे|ग्लूटेन|सोया) से एलर्जी/g, "without $1")
    .replace(
      /(\d+)\s*(?:रुपये|रुपए|रुपयों|रुपय)?\s*(से कम|के अंदर|के भीतर|तक|में)/g,
      (_, n, mode) => (mode === "से कम" ? " under " : " up to ") + n + " ",
    )
    .replace(
      /(मूंगफली|मूँगफली|दूध|अंडे|ग्लूटेन|सोया) (?:के बिना|नहीं|मत डालना)/g,
      "without $1",
    )
    .replace(/तीखा नहीं/g, "mild")
    .replace(/दो (?=डोस|इडली|पराठ|समोस|बर्गर)/g, "two ")
    .replace(token, (k) => " " + words[k] + " ")
    .replace(/\s+/g, " ")
    .trim();
  if (/कितना तीखा|कितनी तीखी/.test(t)) return "how spicy is " + mapped;
  if (/कीमत|कितने का|कितने की/.test(t)) return "how much is " + mapped;
  if (/कितनी देर|कितना समय/.test(t)) return "how long for " + mapped;
  if (/क्या इसमें|क्या इसमे|क्या ये|क्या यह|क्या इस/.test(t)) return "is it " + mapped;
  if (/^(पहला|दूसरा|तीसरा)( वाला)?[?]?$/.test(t)) return mapped;
  if (/\badd$/.test(mapped)) return "add " + mapped.slice(0, -3).trim();
  return mapped || raw;
}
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
  if (/exceed|above your/.test(text))
    return "यह आपके बजट से ज़्यादा है। क्या मात्रा घटाएँ?";
  if (/same restaurant/.test(text))
    return "कार्ट में दूसरे रेस्टोरेंट का खाना है। उसी रेस्टोरेंट के विकल्प दिखाऊँ?";
  if (/food preferences|current preferences/.test(text) && c)
    return "कार्ट की कोई चीज़ आपकी पसंद या डिलीवरी समय से मेल नहीं खाती। कृपया कार्ट जाँचें।";
  if (phase === "alternative")
    return (
      (/run out/.test(text)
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
      " मिनट में डिलीवरी। " +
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
