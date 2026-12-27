// Match whole commands only. Normalize common dictation variants in the
// cart grammar, never in a price, allergen, approval or catalogue search.
export function cartDirective(text: string) {
  const t = text
    .normalize("NFC")
    .trim()
    .toLowerCase()
    .replace(/[.!।]+$/u, "")
    .replace(/\s+/g, " ")
    .replace(/^(?:please |कृपया |zara )| please$/g, "");
  if (
    /^(?:cancel (?:it|that|this|that order|this order|kar do|karo|kr do|kardo)|(?:ise|isko|usse|wo) cancel (?:karo|kar do)|(?:इसे|उसको|वो ऑर्डर) (?:कैंसिल|कैंसल|रद्द) (?:करो|कर दो))$/.test(
      t,
    )
  )
    return "cancel";
  if (
    /^(?:(?:चेक ?आउट|checkout|check out)(?: कर दो| करो| कर दीजिए| kar do| karo)?|(?:review|preview) (?:my |the )?(?:order|cart))$/.test(
      t,
    )
  )
    return "review";
  if (
    /(?:still|abhi bhi|अभी भी|अब भी).*(?:cart|basket|कार्ट|काट)|(?:cart|कार्ट).*(?:still there|abhi bhi|अभी भी)/.test(
      t,
    )
  )
    return "complaint";
  if (
    /^(?:show|view|display|check) (?:my |the )?(?:cart|basket) (?:before (?:clearing|emptying)|(?:and then|then) (?:clear|empty)) (?:it|the cart)$/.test(
      t,
    )
  )
    return "clear";
  const parts = t
    .replace(
      /^(?:(?:no|nahin?|नहीं|नही|नई)[, ]+)?(?:मत करो|ऑर्डर मत करो|मत करना|mat karo|don't (?:place|order) it|do not (?:place|order) it)(?:[,। ]+(?:और |and |aur )?)/u,
      "",
    )
    .replace(/इसे|इसको|उसको|उसे/g, " it ")
    .replace(
      /(?:काट|कार्ट|कारट|बास्केट|टोकरी)|\b(?:cart|basket|kart)\b/g,
      " cart ",
    )
    .replace(
      /(?:एमटी|एम्प्टी|खाली|क्लियर)|\b(?:empty|clear|khali|khaali)\b/g,
      " clear ",
    )
    .replace(
      /(?:डिलीट|डिलिट|निकाल|हटा|रिमूव)|\b(?:delete|remove|hata|hatao|nikaal|nikal)\b/g,
      " remove ",
    )
    .replace(/\s+/g, " ")
    .replace(/cart , (?:clear|remove) /g, (x) => x.replace(", ", ""))
    .split(/\s*(?:[,।]|\band\b|\baur\b| और )\s*/)
    .map((x) =>
      x
        .trim()
        .replace(
          / (?:kar do|karo|krdo|kar dena|do|कर दो|करो|कर दीजिए|दीजिए|दो)$/,
          "",
        )
        .trim(),
    );
  const kinds = parts.map((part) => {
    const p = part
      .replace(
        /\b(?:my|the|from|in|out of|mera|ki|ko|se|mein|me)\b|(?:मेरा|मेरे|से|में|को)/g,
        " ",
      )
      .replace(/\s+/g, " ")
      .trim();
    if (
      /^(?:cart (?:सब |सभी |sab |all )?clear|clear (?:all )?cart|(?:cart (?:सब|सभी|सब कुछ|sab|all|everything)|(?:सब|सभी|sab|all) cart) remove|remove (?:all|everything|all items) cart|remove cart (?:all|everything))$/.test(
        p,
      )
    )
      return "clear";
    if (
      p === "cart remove" ||
      /^(?:(?:इसे|यह|इस|isko|ise|ye|it|that|this|this item|that item) (?:cart )?remove|remove (?:it|this|that|this item|that item)(?: cart)?)$/.test(
        p,
      )
    )
      return "remove";
  });
  if (kinds.every(Boolean) && kinds.includes("clear")) return "clear";
  if (kinds.length === 1 && kinds[0] === "remove") return "remove";
}
