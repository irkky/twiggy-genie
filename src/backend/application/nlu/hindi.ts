const words: Record<string, string> = {
  "रात के खाने": "dinner",
  "दोपहर के खाने": "lunch",
  नाश्ता: "breakfast",
  सुझाव: "suggest",
  दिखाएं: "show",
  दिखाइये: "show",
  "दिखा दो": "show",
  मदद: "help",
  "सबसे अच्छा": "highest rated",
  "सबसे अच्छी": "highest rated",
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
export function hindiRequest(raw: string): string {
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
  if (/^(?:मेरा )?(?:कुल|टोटल|बिल) (?:दिखाओ|बताओ)$/.test(t)) return "show total";
  const removal = t.match(/^(.+?) (?:को )?(?:कार्ट से )?हटा दो$/);
  if (removal) return "remove " + hindiRequest(removal[1]);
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
    .replace(/(\d+)\s*(?:रुपये|रुपए)/g, "$1 rupees")
    .replace(/तीखा नहीं/g, "mild")
    .replace(/दो (?=डोस|इडली|पराठ|समोस|बर्गर)/g, "two ")
    .replace(token, (k) => " " + words[k] + " ")
    .replace(/\s+/g, " ")
    .trim();
  if (/कितना तीखा|कितनी तीखी/.test(t)) return "how spicy is " + mapped;
  if (/कीमत|कितने का|कितने की/.test(t)) return "how much is " + mapped;
  if (/^(?:कितना टाइम लगेगा|कितनी देर लगेगी|कब तक आएगा)[?।! ]*$/.test(t))
    return "how long for that";
  if (/कितनी देर|कितना समय/.test(t)) return "how long for " + mapped;
  if (/क्या इसमें|क्या इसमे|क्या ये|क्या यह|क्या इस/.test(t)) return "is it " + mapped;
  if (/^(पहला|दूसरा|तीसरा)( वाला)?[?]?$/.test(t)) return mapped;
  if (/\badd$/.test(mapped)) return "add " + mapped.slice(0, -3).trim();
  return mapped || raw;
}
