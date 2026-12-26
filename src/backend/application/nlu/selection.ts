import { names, numbers } from "./actions";
import { ordinal, ranking, score } from "./dialogue";
import { prepare } from "./normalize";
import type { Food } from "../../../shared/types/food";

// Ground quantity, reference and directive independently. Only recognized
// slot words and connectors may be consumed. Unparsed conditions never write.
const counts: Record<string, number> = {
  ...numbers,
  do: 2,
  couple: 2,
  pair: 2,
  twice: 2,
  double: 2,
  triple: 3,
};
const countWord =
  /\b(?:\d+|zero|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|chaar|paanch|couple|pair|twice|double|triple)\b/g;
const position =
  /\b(?:the )?(first|second|third|1st|2nd|3rd|cheapest|fastest|quickest|highest rated|spiciest|mildest|sabse sasta)(?: one| wa+la| wa+li| wa+le| option)?(?: dish| item| option)?\b/;
const change =
  /\b(?:make (?:it|that|this)|set (?:it|that|this)(?: to)?|change (?:it|that|this) to|quantity|qty|rakhna|rakho)\b/;
const directive =
  /\b(?:add|order|buy|get me|put|bring me|send me|i'll have|i'll take|place an order|place the order)\b/g;
const words = new Set(
  "please just kindly for the this it that these those them of my me a an only and in to into cart basket bag quantity qty portions portion pieces piece plates plate servings serving times copies units packs baar tho hi ko ka ki ke mujhe mere liye wala wale wali ye yeh is isi wo woh us usi mein me ek zara bhi pls plz sirf bas Q ITEM INDEX REF CHANGE CHOOSE ADD".split(
    " ",
  ),
);
const correction =
  /\b(?:actually|instead|rather|i meant|correction|sorry|no wait|mera matlab)\b/;
const references =
  /\b(?:this|it|that|these|those|them|ye|yeh|isi|isko|usko|wahi|wo|woh|is wale|us wale)\b/;

export function orderEvidence(text: string) {
  const polite = /^(?:please )?(?:can|could|would|will) you\b/i.test(
    text.trim(),
  );
  if (
    /₹|[-+−–]\s*\d|\d[.,/]\d|["“”]|\b(?:not|never|don't|dont|without|if|unless|when|or|except|nahi|nahin|mat|do not|bina|maybe|ago|whether)\b|नहीं|मत |अगर|बिना/i.test(
      text,
    ) ||
    (!polite && text.includes("?"))
  )
    return;
  const raw = text
    .toLowerCase()
    .trim()
    .replace(
      /^actually,? (?:just|only) (\d+|one|two|three|four|five)[!. ]*$/,
      "make it $1",
    )
    .replaceAll("’", "'")
    .replace(/\b(?:theek|thik|thikk|thek) (?:hai|he|h)\b/g, "okay")
    .replace(
      /\b(?:pichh?la|pichh?ala|pichhle|pichle|previous|earlier|last|suggestion|suggested|recommended) (?:wa+l[aei]|one|dish|item)\b/g,
      " it ",
    )
    .replace(
      /\b(?:your (?:suggestion|recommendation|pick)|the one you (?:suggested|recommended)|what you suggested)\b/g,
      " that ",
    )
    .replace(/(?:पिछल[ेाी]|सुझाया हुआ|सुझाव) वाल[ेाी]/gu, " that ")
    .replace(/\b(?:waala|waale|waali)\b/g, (w) => w.replace("aa", "a"))
    .replace(/[०-९]/g, (n) => String(n.charCodeAt(0) - 2406))
    .replace(/(?:ओर्डर|ओडर|ओरर|आडर|ऑर्डर)/gu, " order ")
    .replace(/आलू (?:का )?परा[ठथ][ेा]/gu, " aloo paratha ")
    .replace(/परा[ठथ][ेा]/gu, " paratha ")
    .replace(/सेकें?ड|दूसर[ेाी]/gu, " second ")
    .replace(/पहल[ेाी]/gu, " first ")
    .replace(/तीसर[ेाी]/gu, " third ")
    .replace(/(?:काट|कार्ट) में/gu, " ")
    .replace(/(?:डाल|जोड़)(?: दो|ो| दीजिए)?/gu, " add ")
    .replace(/(?:इसकी|इसको|इसे|इसी|इस वाले|उसकी|उसको|उसे|वही|ये|यह)/gu, " that ")
    .replace(/कर दो|करो|कर दीजिए/gu, " ")
    .replace(
      /(?:एक|दो|तीन|चार|पाँच|पांच)(?![\p{L}\p{M}])/gu,
      (w) =>
        " " +
        (
          {
            एक: "one",
            दो: "two",
            तीन: "three",
            चार: "four",
            पाँच: "five",
            पांच: "five",
          } as Record<string, string>
        )[w] +
        " ",
    )
    .replace(/ठो|पीस|प्लेटें?|प्लेट|क्वांटिटी|मात्रा/gu, " quantity ")
    .replace(/(?:वाला|वाले|को|मेरे लिए|कृपया|चुनो|चुनिए)/gu, " ")
    .replace(/(?:ठीक है|हाँ|हां)/gu, " okay ")
    .replace(/\b(?:daal|dal|jod|jodh) (?:do|dena|dijiye)\b/g, " add ")
    .replace(/\b(?:kar do|kar dena|karo|krdo|kr do|karna|kar dijiye)\b/g, " ")
    .replace(/\b(?:isko|usko|isse|usse|wahi)\b/g, " that ")
    .replace(/\b(?:pehla|pehle|pahla|pehli)\b/g, "first")
    .replace(/\b(?:doosra|dusra|doosre|dusre)\b/g, "second")
    .replace(/[.,।!]/g, " ")
    .replace(/\?$/, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(
      /^(?:(?:okay|ok|yes|haa|haan|please|actually|kindly|pls|plz|can you|could you|would you|will you) )+/,
      "",
    );
  if (/^(?:my |the |this |that )order\b|^order (?:of|for) /i.test(raw)) return;
  const { canonical: t, restaurant } = prepare(raw);
  if (
    restaurant ||
    /\b(?:and|aur) (?:this|that|these|those|it|yeh|wo)\b/.test(t) ||
    /\b(?:that|this|those|these) (?:and|aur) (?!make|set|change)/.test(t)
  )
    return;
  const named = t.match(names)?.[0];
  const index = ordinal(t),
    rank = ranking(t);
  if (rank?.relative) return;
  const reference = references.test(t);
  const actions = t.match(directive) ?? [];
  const explicit = !!actions.length;
  const choose =
    /^(?:let's go with|go with|i choose|i want|choose|pick|select) /;
  const edit = change.test(t);
  if (
    !explicit &&
    !edit &&
    !choose.test(t) &&
    index == null &&
    !(named && /दो कर दो/.test(text))
  )
    return;
  if (
    actions.length > 1 &&
    !(actions.join(" ") === "order add" && /add$/.test(t))
  )
    return;
  let rest = t
    .replace(names, " ITEM ")
    .replace(position, " INDEX ")
    .replace(/\b(this|that) one\b/g, "$1")
    .replace(choose, "CHOOSE ")
    .replace(/\bi want to\b/, " ")
    .replace(directive, " ADD ")
    .replace(change, " CHANGE ")
    .replace(/\s+/g, " ")
    .trim();
  const amounts = rest.match(countWord) ?? [];
  const parts = rest.split(correction);
  const corrected =
    parts.length === 2 &&
    parts[0].match(countWord)?.length === 1 &&
    parts[1].match(countWord)?.length === 1;
  if (amounts.length > 1 && !corrected) return { problem: "quantity" } as const;
  const amount = amounts.at(-1);
  const qty = amount ? (counts[amount] ?? Number(amount)) : undefined;
  rest = rest.replace(countWord, " Q ").replace(correction, " ").trim();
  if (rest.split(/\s+/).some((w) => !words.has(w))) return;
  if (
    (qty != null && (!Number.isInteger(qty) || qty < 1 || qty > 99)) ||
    (!qty && edit)
  )
    return { problem: "quantity" } as const;
  if (index != null && rank) return { problem: "choice" } as const;
  return { explicit, edit, index, rank, named, reference, qty };
}
export function selection(
  text: string,
  options: Food[],
  focus?: string,
  suggestion?: string,
) {
  if (!options.length) return;
  const e = orderEvidence(text);
  if (!e || e.problem) return e;
  const { index, rank, named, reference, qty, explicit, edit } = e;
  const suggested =
    /\b(?:suggestion|suggested|recommendation|recommended|your pick)\b|सुझा/i.test(
      text,
    );
  const previous =
    /\b(?:pichh?ala|pichh?la|pichhle|pichle|previous|earlier|last)\b|पिछल/i.test(
      text,
    );
  if (suggested || previous) {
    const id = suggested ? suggestion : focus;
    if (!id || !options.some((d) => d.id === id) || index != null || rank)
      return { problem: "choice" } as const;
    focus = id;
  }
  if (
    !named &&
    index == null &&
    !rank &&
    !reference &&
    !(explicit && focus && options.some((d) => d.id === focus)) &&
    !(
      explicit &&
      options.length === 1 &&
      /^(?:please )?order (?:kar do|karo|krdo)[.! ]*$/i.test(text)
    )
  )
    return { problem: "choice", qty, explicit } as const;
  let available = options.filter(
    (d) => !named || d.name.toLowerCase().includes(named),
  );
  if (index != null) available = available.filter((d) => d === options[index]);
  else if (rank) {
    const best = Math.min(...available.map((d) => score(d, rank)));
    available = available.filter((d) => score(d, rank) === best);
  } else if (focus && (!named || reference))
    available = available.filter((d) => d.id === focus);
  if (!available.length && named && index == null && !rank) return;
  if (!available.length) return { problem: "choice" } as const;
  if (available.length !== 1)
    return {
      problem: "choice",
      qty,
      explicit,
      choices: available,
    } as const;
  return {
    dish: available[0],
    qty,
    explicit,
    edit,
    pointed: index != null || !!rank,
    index: options.indexOf(available[0]),
  } as const;
}
