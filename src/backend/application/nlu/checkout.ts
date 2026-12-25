// Only a whole, independently recognizable user approval can consume a
// pending preview. The sole permitted suffix is a read of the resulting order.
export function approval(text: string) {
  const raw = text
    .toLowerCase()
    .normalize("NFC")
    .trim()
    .replace(/[,!।.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const tail =
    /(?: and(?: then)?| aur| और) (?:track (?:it|that|my order|the order)(?: for me)?|(?:ise |isko )?track (?:karo|kar do)|ट्रैक (?:करो|कर दो))$/;
  const main = raw.replace(tail, "").replace(/^(?:please )|(?: please)$/g, "");
  const yes =
    /^(?:(?:yes|yeah|yep|go ahead|confirm|confirmed)(?: (?:please )?(?:place|confirm|order)(?: it| that| the order| my order| this order)?)?|(?:confirm|place) (?:the |my |this )?order|(?:haan|han|ha|ji haan|pakka)(?: (?:order |confirm )?(?:kar do|karo|krdo))?|kar do|(?:जी )?हा[ँं](?: (?:ऑर्डर |कन्फर्म )?(?:करो|कर दो))?|ऑर्डर पक्का करो)$/u;
  return yes.test(main) ? { track: tail.test(raw) } : undefined;
}
