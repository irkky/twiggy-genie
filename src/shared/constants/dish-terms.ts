export const dishTerms = [
  "hyderabadi chicken biryani",
  "grilled chicken bowl",
  "paneer butter masala",
  "schezwan fried rice",
  "chicken kathi roll",
  "mysore masala dosa",
  "paneer tikka salad",
  "chettinad chicken",
  "chocolate brownie",
  "veg hakka noodles",
  "kung pao chicken",
  "chicken biryani",
  "veg dum biryani",
  "butter chicken",
  "egg fried rice",
  "millet khichdi",
  "mutton biryani",
  "paneer biryani",
  "veg manchurian",
  "chilli paneer",
  "chole bhature",
  "fruit custard",
  "peanut chikki",
  "sprouts chaat",
  "aloo paratha",
  "kadai paneer",
  "quinoa salad",
  "cold coffee",
  "dal makhani",
  "egg biryani",
  "crab masala",
  "gulab jamun",
  "idli sambar",
  "masala dosa",
  "prawn curry",
  "fried rice",
  "jeera rice",
  "lemon rice",
  "manchurian",
  "rogan josh",
  "bhel puri",
  "dessert",
  "desserts",
  "medu vada",
  "pani puri",
  "pav bhaji",
  "rava upma",
  "veg thali coastal",
  "veg thali",
  "fish fry",
  "rasmalai",
  "vada pav",
  "biryani",
  "brownie",
  "chicken",
  "khichdi",
  "noodles",
  "paratha",
  "burger",
  "coffee",
  "dabeli",
  "paneer",
  "samosa",
  "pasta",
  "pizza",
  "salad",
  "sweet",
  "thali",
  "crab",
  "dosa",
  "fish",
  "idli",
  "naan",
  "rice",
  "roll",
  "upma",
];
// Small bounded edit-distance window. Never used to authorize a selection.
export function distance(a: string, b: string, transpose = false) {
  if (a.length > 80 || b.length > 80 || Math.abs(a.length - b.length) > 3)
    return Infinity;
  let prior: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        transpose &&
          i > 1 &&
          j > 1 &&
          a[i - 2] === b[j - 1] &&
          a[i - 1] === b[j - 2]
          ? prior[j - 2] + 1
          : Infinity,
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + Number(a[i - 1] !== b[j - 1]),
      );
    prior = row;
    row = next;
  }
  return row[b.length];
}

// Romanized Hindi often varies in vowel length, aspiration and v/w spelling.
// Keep the first sound and consonants. Short keys need stronger evidence.
function sounds(word: string) {
  const folded = word
    .replace(/w/g, "v")
    .replace(/([bgkdpt])h/g, "$1")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/(.)\1+/g, "$1");
  const key = folded[0] + folded.slice(1).replace(/[aeiou]/g, "");
  return key.length >= 3 ? key : folded;
}
const vocabulary = [...new Set(dishTerms.flatMap((term) => term.split(" ")))];
const keys = vocabulary.map((word) => ({
  word,
  key: sounds(word),
  standalone: dishTerms.includes(word),
}));

function correctWord(input: string, single: boolean) {
  if (vocabulary.includes(input)) return input;
  if (input.length < 4 || input.length > 16) return;
  const key = sounds(input);
  let best = Infinity,
    choice: string | undefined;
  for (const item of keys) {
    const { word } = item;
    if (single && !item.standalone) continue;
    if (word.length < 4 || Math.abs(input.length - word.length) > 3) continue;
    const phonetic = key === item.key;
    if (!phonetic && word[0] !== input[0]) continue;
    const d = distance(input, word, true);
    const max = phonetic
      ? 3
      : Math.min(2, Math.floor(Math.min(word.length, input.length) / 4));
    if (d > max) continue;
    const cost = d - (phonetic ? 1.25 : 0);
    if (cost === best) choice = undefined;
    if (cost < best) {
      choice = word;
      best = cost;
    }
  }
  return choice;
}

// Keep every word. An unknown or ambiguous modifier must not be silently dropped.
export function correctDish(text: string) {
  text = text.replace(/[()]/g, " ").trim().replace(/\s+/g, " ");
  if (!/^[a-z ]{4,60}$/.test(text)) return;
  const words = text.split(/\s+/);
  if (words.length > 5) return;
  const mapped: string[] = [];
  for (const word of words) {
    const match = correctWord(word, words.length === 1);
    if (!match) return;
    mapped.push(match);
  }
  const query = mapped.join(" ");
  if (
    query === text ||
    !dishTerms.some((t) => mapped.every((w) => t.split(" ").includes(w)))
  )
    return;
  return query;
}
