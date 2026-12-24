// Culinary associations are retrieval hints, never ingredient or nutrition claims.
const aliases: [RegExp, string][] = [
  [
    /\b(?:gol ?gapp[ae]s?|puchkas?|ph?uchkas?|gup ?chup|pani ?ke ?batashe|panipuri)\b|गोलगप्प[ेा]|पानी पूरी|पुचका/u,
    "pani puri",
  ],
  [/\b(?:vada ?paav|wada ?p[aao]+v|vada pavs)\b|वडा पाव/, "vada pav"],
  [/\b(?:paav bhaji|pavbhaji|pao bhaji)\b|पाव भाजी/, "pav bhaji"],
  [/\b(?:bhelpuri|bhel(?! puri))\b|भेलपुरी|भेल पूरी/, "bhel puri"],
  [/\bsteamed rice cakes?\b/, "idli"],
  [/\bmasala dosai\b/, "masala dosa"],
  [/\b(?:dosai|thosai|dosay)\b|दोसा/, "dosa"],
  [/\b(?:idly|idlis|idlii)\b/, "idli"],
  [/\b(?:medhu vadai|medu vadai)\b/, "medu vada"],
  [/\b(?:chhole bhature|chana bhatura|chole bhatura)\b/, "chole bhature"],
  [/\b(?:aloo parantha|alu paratha|potato flatbread)\b/, "aloo paratha"],
  [/\b(?:khichri|khichadi|khichuri|kichdi)\b|खिचड़ी/, "khichdi"],
  [/\b(?:murgh makhani|murg makhani)\b|मुर्ग मखनी/, "butter chicken"],
  [/\b(?:dal makhni|daal makhani)\b/, "dal makhani"],
  [/\b(?:anda biryani|ande ki biryani)\b/, "egg biryani"],
  [/\b(?:cottage cheese)\b/, "paneer"],
  [/\b(?:ras malai|roshomalai)\b|रसमलाई/, "rasmalai"],
  [/\b(?:shrimp curry|jhinga curry)\b/, "prawn curry"],
];
export function regionalDish(raw: string) {
  const text = raw.toLowerCase().normalize("NFC");
  return aliases.find(([pattern]) => pattern.test(text));
}

export const attributes = [
  "crunchy",
  "creamy",
  "refreshing",
  "steamed",
  "street",
  "movie",
  "celebration",
  "sharing",
  "tea",
  "comfort",
  "hearty",
  "tangy",
  "treat",
  "light",
  "brunch",
] as const;
export type Attribute = (typeof attributes)[number];
export type Retrieval = {
  tags: Attribute[];
  keyword?: string;
  cuisine?: string;
};
// Query patterns and dish-family patterns are paired so search and ranking agree.
const lexicon: Record<Attribute, [RegExp, RegExp]> = {
  crunchy: [
    /\b(?:crisp[y]?|crunchy|crunch|kurkur[aiye]|karara|karkara)\b|कुरकुर[ाीे]?|करारा/,
    /dosa|medu vada|bhel|pani puri|chikki|fish fry|vada pav/,
  ],
  creamy: [
    /\b(?:creamy|rich and buttery|buttery|malai ?dar)\b|मलाईदार/,
    /makhani|butter|rasmalai|custard/,
  ],
  refreshing: [
    /\b(?:refreshing|cooling|summer heat|garmi mein|thanda)\b|ठंडा/,
    /salad|custard|rasmalai|lemon rice/,
  ],
  steamed: [
    /\b(?:steamed rice cakes?|steamed breakfast|steamed snack)\b|भाप में पका/,
    /idli/,
  ],
  street: [
    /\b(?:chaat|street style(?: chaat)?|street snacks?|bazaar snacks?|thele wala)\b|चाट/,
    /chaat|bhel|pani puri|dabeli|pav bhaji|vada pav|kathi roll/,
  ],
  movie: [
    /\b(?:movie night|movie marathon|match day|game night|movie snacks?|watching (?:a )?(?:movie|match))\b|मूवी नाइट/,
    /roll|vada pav|dabeli|bhel|brownie|chikki/,
  ],
  celebration: [
    /\b(?:birthday|celebrat\w*|anniversary|party treats?|khushi ka mauka)\b|जन्मदिन|जश्न/,
    /brownie|gulab jamun|rasmalai|custard/,
  ],
  sharing: [
    /\b(?:house party|party food|family gathering|friends over|shareable|potluck|office party)\b|पार्टी/,
    /biryani|manchurian|chilli paneer|fried rice|noodles|gulab jamun/,
  ],
  tea: [
    /\b(?:tea ?time|high tea|with chai|chai ke saath|evening snacks?)\b|चाय के साथ/,
    /vada pav|medu vada|dabeli|chikki|bhel/,
  ],
  comfort: [
    /\b(?:comfort(?:ing)?|homesick|rough day|long day|warming|home style|homestyle|ghar jaisa|cozy|cosy|rainy day|monsoon|baarish|barish)\b|घर जैसा|बारिश/,
    /khichdi|dal |paratha|idli|curry/,
  ],
  hearty: [
    /\b(?:hearty|filling|famished|starving|pet bhar\w*)\b|पेट भर/,
    /thali|biryani|bhature|paratha|fried rice|bowl/,
  ],
  tangy: [
    /\b(?:tangy|zesty|chatp[au]t[aiye]+|khatta meetha)\b|चटपट/,
    /chaat|pani puri|bhel|pav bhaji|dabeli|lemon rice/,
  ],
  treat: [
    /\b(?:sweet tooth|treat myself|kuch meetha|mithai|sweet treat)\b|कुछ मीठा|मिठाई/,
    /rasmalai|custard|gulab jamun|brownie|chikki/,
  ],
  light: [
    /\b(?:light bite|light snack|halka phulka|something fresh)\b|हल्का फुल्का/,
    /salad|idli|upma|sprouts/,
  ],
  brunch: [
    /\b(?:brunch|nashta|nashta time|morning bite|tiffin)\b|नाश्ता/,
    /dosa|idli|paratha|upma|medu vada/,
  ],
};
export function queryTags(raw: string) {
  const text = raw.toLowerCase().replace(/[-‐]/g, " ");
  return attributes.filter((tag) => lexicon[tag][0].test(text));
}
export function withoutTags(text: string, tags: Attribute[]) {
  return tags.reduce(
    (rest, tag) => rest.replace(lexicon[tag][0], " "),
    text.replace(/[-‐]/g, " "),
  );
}
export function matchesAttribute(name: string, tag: Attribute) {
  return lexicon[tag][1].test(name.toLowerCase());
}
export function searchName(d: { name: string }) {
  return d.name
    .toLowerCase()
    .replace(/ \((regular|large|special|combo)\)$/, "")
    .replace(/[()]/g, "");
}
export function relevance(d: { name: string; cuisine: string }, r: Retrieval) {
  const name = searchName(d);
  if (r.cuisine && !d.cuisine.toLowerCase().includes(r.cuisine)) return 0;
  if (
    r.keyword &&
    !r.keyword.split(" ").every((t) => name.split(" ").includes(t))
  )
    return 0;
  const hits = r.tags.filter((tag) => matchesAttribute(name, tag)).length;
  if (hits < r.tags.length || (!hits && !r.keyword && !r.cuisine)) return 0;
  return (r.keyword ? (name === r.keyword ? 4 : 2) : 0) + hits;
}
