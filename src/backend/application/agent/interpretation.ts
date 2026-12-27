import { foodQuestion } from "./food-question";
import type { Operation } from "./operation";
import { approval } from "../nlu/checkout";
import { parseTurn, affirm, injection } from "../nlu/parse";
import { names } from "../nlu/actions";
import { selection, orderEvidence } from "../nlu/selection";
import { ordinal } from "../nlu/dialogue";
import { personalRequest } from "../nlu/personal";
import { conversationTopic, localize, social } from "./conversational-replies";
import { freshness, type State } from "./state";
import type { Language } from "./wording";
import type { Cart } from "../../../shared/types/cart";
import type { Proposal } from "../nlu/proposal";
import type { Food } from "../../../shared/types/food";

export function control(text: string) {
  const t = text.trim().toLowerCase();
  return (
    !!approval(t) ||
    injection.test(t) ||
    // A provider can misread these history requests as an empty-cart lookup.
    personalRequest(t)?.kind === "favourites" ||
    /^(?:order )?my usual[.!? ]*$/.test(t) ||
    /^(?:चेकआउट|चेक आउट|ऑर्डर की पुष्टि|ऑर्डर कन्फर्म|मेरा कार्ट दिखाओ|कार्ट दिखाओ|ऑर्डर (?:करो|कर दो)|(?:मेरा )?ऑर्डर (?:रद्द|कैंसिल) (?:करो|कर दो))[।.! ]*$/.test(
      t,
    ) ||
    affirm.test(t) ||
    /^(?:हाँ|हां|जी हाँ|जी हां|हाँ,? ऑर्डर कर दो|ऑर्डर पक्का करो|no|stop|cancel|nope|नहीं|clear cart|show cart|view cart|checkout|review order|cancel my order|track order #[\da-f-]{36})[.! ।]*$/.test(
      t,
    )
  );
}

type Route = {
  query?: string;
  operation?: Operation;
  awaitListing?: boolean;
  quantityChoice?: State["quantityChoice"];
  freshCategory?: boolean;

  readOnly?: boolean;
  qty?: number;
  reply?: string;
  foods?: Food[];
  guideSources?: { name: string; url: string }[];
  topic?: string;
  conflict?: boolean;
};

// A proposal can disambiguate reads or veto a write. Only fully consumed
// commands from the raw user message can be rewritten as a commerce action.
export function decide(
  text: string,
  state: State,
  cart: Cart,
  lang: Language,
  hint?: Proposal,
): Route {
  const tr = localize(lang);
  const topic = conversationTopic(text, hint);
  const normal = text
    .trim()
    .toLowerCase()
    .replace(/[.,!।]+$/, "")
    .replace(/\s+/g, " ");
  if (/^(?:hi|hey|hello|namaste|नमस्ते)[!. ]*$/i.test(text.trim()))
    return {
      topic: "greeting",
      reply: state.orderRef
        ? tr(
            "Hi again! Want to check your order or find something else?",
            "नमस्ते! ऑर्डर देखें या कुछ और ढूँढें?",
            "Phir se hello! Order check karein ya kuch aur dekhein?",
          )
        : tr(
            "Hi! What are you in the mood for?",
            "नमस्ते! क्या खाने का मन है?",
            "Hi! Aaj kya khane ka mann hai?",
          ),
    };
  if (hint?.negationScope === "action" || hint?.negationScope === "checkout")
    return {
      reply: tr(
        "I’ve left your cart and orders unchanged.",
        "मैंने कार्ट या ऑर्डर में कोई बदलाव नहीं किया।",
        "Cart aur order mein kuch nahi badla.",
      ),
      readOnly: true,
    };
  const reordering =
    /^(?:(?:can|could|would|will) you )?(?:please )?(?:reorder|repeat (?:my |the |that |this |last |previous )*(?:order|meal)|order again|dobara order|phir se order|दोबारा ऑर्डर)(?: (?:my|the|this|that|last|previous|same|order|it|one|again|please|kar|do|karo|करो|कर|दो))*[?]?$/u.test(
      normal,
    );
  if (reordering && !state.pending) {
    if (
      hint &&
      (hint.ambiguous || hint.intent !== "action" || hint.action !== "reorder")
    )
      return { reply: social("help", lang, state), conflict: true };
    return {
      operation: {
        kind: "reorder",
        id: /last|previous/.test(normal) ? undefined : state.orderRef?.id,
      },
    };
  }
  if (
    /\b(?:receipt|invoice|download (?:my |the )?bill|raseed)\b|रसीद/.test(
      normal,
    ) ||
    hint?.intent === "receipt"
  )
    return {
      operation: { kind: "receipt", id: state.orderRef?.id },
      readOnly: true,
    };
  if (
    /^(?:please )?(?:review|preview|check out|checkout|place|order|confirm)(?: (?:my|this|that|the|current|cart|items|order|it|now|please|for me))*$/.test(
      normal,
    ) &&
    cart.items.length &&
    !state.options?.length &&
    !/^(?:order|confirm)$/.test(normal)
  )
    return { operation: { kind: "review" } };
  if (
    /\b(?:order|place)\b.*\b(?:in (?:my|the) cart|cart right now)\b/.test(
      normal,
    ) &&
    !/[?]|\b(?:if|never|not|don't|unless)\b/.test(normal)
  )
    return { operation: { kind: "review" } };

  const guide =
    topic !== "health" &&
    foodQuestion(text, state, lang, hint?.intent === "ingredients");
  if (guide) return guide;
  if (topic) return { topic, reply: social(topic, lang, state) };
  const raw = text
    .trim()
    .replace(/^(?:um+|uh+|oh+)[, .]+/i, "")
    .replace(/(?:[., ]+(?:oh+|um+|uh+|hmm+)[.! ]*)+$/i, "")
    .trim();
  const parsed = parseTurn(raw);
  const t = parsed.canonical;
  const ask = !state.options?.length
    ? tr(
        "Which dish and restaurant would you like?",
        "कौन सी डिश और किस रेस्टोरेंट से चाहिए?",
        "Kaunsi dish aur kis restaurant se chahiye?",
      )
    : tr(
        "Which dish should I use? Choose a restaurant or a number from the list.",
        "किस रेस्टोरेंट से लूँ? सूची में उसका नंबर भी बता सकते हैं।",
        "Kis restaurant se loon? List ka number bhi bata sakte ho.",
      );
  const count = tr(
    "How many portions should I use?",
    "कितनी प्लेट चाहिए?",
    "Kitni plates chahiye?",
  );
  const current = state.options ?? [];
  const evidence = orderEvidence(raw);
  const earlier = state.earlier;
  // An explicit dish plus an ordinal can refer back to a different menu.
  // Bare ordinals always belong to the current list.
  const returnToList = !!(
    earlier &&
    earlier.until > Date.now() &&
    current.length &&
    evidence?.explicit &&
    evidence.index != null &&
    evidence.named &&
    !current.some((d) => d.name.toLowerCase().includes(evidence.named!)) &&
    earlier.options[evidence.index]?.name.toLowerCase().includes(evidence.named)
  );
  const restaurant = normal
    .replace(/^(?:choose |pick |from |select |the one from )/, "")
    .replace(/ please$/, "");
  const byName = current.filter(
    (d) => d.restaurant.toLowerCase() === restaurant,
  );
  const namedChoice =
    state.choiceTask && byName.length === 1 ? byName[0] : undefined;
  const pick =
    state.display &&
    state.display.until > Date.now() &&
    !state.edit &&
    !state.swap
      ? namedChoice
        ? {
            dish: namedChoice,
            pointed: true,
            explicit: false,
            edit: false,
            index: current.indexOf(namedChoice),
            qty: undefined,
            problem: undefined,
          }
        : returnToList
          ? selection(raw, earlier!.options)
          : selection(raw, current, state.focus, state.suggestedId)
      : undefined;
  if (
    state.choiceTask &&
    state.choiceTask.cartVersion === cart.version &&
    state.display &&
    state.choiceTask.until > Date.now() &&
    parsed.entities.dish &&
    t === parsed.entities.dish &&
    current.every((d) => d.name.toLowerCase().includes(t))
  ) {
    return {
      reply: ask,
      foods: current,
      qty: state.choiceTask.quantity,
      awaitListing: true,
    };
  }
  // A likely misspelling can prompt selection, never authorize an add.
  if (
    current.length &&
    /^(?:(?:th[i e]+k hai|theek hai|ok(?:ay)?|please|kar do) )*(?:orderr+|ordr|oerder|oder)(?: kar do| karo| please)?$/i.test(
      normal,
    )
  )
    return { reply: ask, foods: current };
  const ambiguity = tr(
    "I’m not sure which change you want. Please tell me the dish and quantity.",
    "कौन सा बदलाव करना है? डिश और मात्रा बताइए।",
    "Kaunsi dish aur kitni quantity chahiye?",
  );
  if (
    /\b(?:jo (?:achha|accha)|whatever|whichever|you choose|your choice)\b/i.test(
      raw,
    )
  )
    return { reply: ask, foods: current };
  if (
    /^(?:what (?:did )?i order(?:ed)?|what was (?:in )?my (?:last )?order)[?!. ]*$/i.test(
      raw,
    )
  )
    return { operation: { kind: "history" }, readOnly: true };
  if (
    /^(?:when|how long|how soon|what time)\b.*\b(?:reach|arriv\w*|deliver\w*|my order|eta)\b/i.test(
      raw,
    )
  )
    return {
      operation: { kind: "track", id: state.orderRef?.id },
      readOnly: true,
    };
  const imperative =
    /\b(?:add|order|buy|put|place|remove|edit|cancel|delete|empty|clear|change|swap|switch|replace|make|set|repeat|reorder|get me|hata|kar do|karo|rakhna)\b|ऑर्डर|ओर्डर|ओडर|ओरर|आडर|डाल|कर दो|हटा|जोड़ो|जोड़ दीजिए|बदलो/i.test(
      raw,
    );
  if (!pick && hint?.intent === "cart" && hint.action === "none")
    return { operation: { kind: "cart" }, readOnly: true };
  if (imperative && /[-−–+]\s*\d|\d[.,/]\d/.test(raw)) return { reply: count };
  if (
    imperative &&
    (/["“”‘’`]|\b(?:unless|if|would i|what if|maybe|might|should i|not|never|dont|don't|nahi|nahin|mat|instead of)\b|अगर|नहीं|मत |\?\s*$/i.test(
      raw,
    ) ||
      /^my order\b/i.test(raw)) &&
    !pick &&
    !["track", "history", "capability", "details"].includes(parsed.primary)
  )
    return { reply: ambiguity };
  // Repeating an order request during review must not increment a line again.
  const mine = cart.items.filter((d) => d.mine);
  const item = mine.length === 1 ? mine[0] : undefined;
  if (item && !current.length && !state.edit && !state.swap) {
    const same = state.ref === item.id;
    if (
      same &&
      evidence &&
      !evidence.problem &&
      !evidence.qty &&
      !evidence.named &&
      ((state.earlier?.options[evidence.index ?? -1]?.id === item.id &&
        evidence.index != null &&
        /\b(?:karo|kar do|choose|pick)\b/i.test(raw)) ||
        (evidence.explicit &&
          state.earlier?.suggestedId === item.id &&
          /\b(?:suggestion|recommended|suggested|recommendation)\b/i.test(raw)))
    )
      return { operation: { kind: "review" } };
    if (
      same &&
      evidence?.explicit &&
      evidence.qty &&
      !evidence.reference &&
      !evidence.named &&
      evidence.index == null &&
      !evidence.rank &&
      !evidence.edit &&
      /\badd\b/i.test(raw)
    ) {
      return {
        quantityChoice: {
          id: item.id,
          count: evidence.qty,
          version: cart.version,
          until: Date.now() + freshness,
        },
        reply: tr(
          "You have " +
            item.quantity +
            " × " +
            item.name +
            ". Do you want " +
            evidence.qty +
            " in total or " +
            evidence.qty +
            " more?",
          "कार्ट में " +
            item.quantity +
            " × " +
            item.name +
            " है। कुल " +
            evidence.qty +
            " चाहिए या " +
            evidence.qty +
            " और?",
          "Cart mein " +
            item.quantity +
            " × " +
            item.name +
            " hai. Total " +
            evidence.qty +
            " chahiye ya " +
            evidence.qty +
            " aur?",
        ),
      };
    }
    if (
      evidence &&
      !evidence.problem &&
      evidence.qty &&
      evidence.index == null &&
      !evidence.rank &&
      (evidence.edit || (evidence.reference && state.ref === item.id)) &&
      (!evidence.named || item.name.toLowerCase().includes(evidence.named)) &&
      (evidence.reference || !!state.pending || !!evidence.named)
    ) {
      if (
        hint &&
        (hint.ambiguous ||
          (hint.quantity != null && hint.quantity !== evidence.qty) ||
          hint.intent !== "action" ||
          !["add", "edit"].includes(hint.action))
      )
        return { reply: ambiguity, conflict: true };
      return {
        operation: { kind: "edit", id: item.id, quantity: evidence.qty },
      };
    }
  }
  if (
    item &&
    state.ref === item.id &&
    evidence?.explicit &&
    evidence.named &&
    !evidence.qty &&
    evidence.index == null &&
    !evidence.rank &&
    item.name.toLowerCase().includes(evidence.named) &&
    !current.some((d) => d.name.toLowerCase().includes(evidence.named!))
  )
    return { operation: { kind: "review" } };
  const retry = t
    .replace(/^(?:okay|ok)[, ]+/, "")
    .replace(/(?: for me)?(?: please)?[.! ]*$/, "")
    .replace(/^please /, "")
    .replace(names, "ITEM");
  if (
    item &&
    !current.length &&
    !state.edit &&
    !state.swap &&
    (/^place (?:an |the )?order$/.test(retry) ||
      (state.pending &&
        (/^order (?:it|that|this)$/.test(retry) ||
          (/^order ITEM$/.test(retry) &&
            item.name.toLowerCase().includes(parsed.entities.dish ?? t)) ||
          (/^order \d+ (?:quantity|qty)$/.test(retry) &&
            Number(retry.split(" ")[1]) === item.quantity))))
  )
    return { operation: { kind: "review" } };
  if (pick) {
    if (pick.problem) {
      const updating =
        state.choiceTask &&
        state.choiceTask.cartVersion === cart.version &&
        pick.qty &&
        "choices" in pick &&
        pick.choices?.map((d) => d.id).join() === state.choiceTask.ids.join() &&
        orderEvidence(raw)?.edit;
      if (
        updating &&
        (!hint || hint.action === "edit" || hint.action === "add") &&
        (!hint?.quantity || hint.quantity === pick.qty)
      )
        return {
          reply: ask,
          qty: pick.qty,
          foods: current,
          awaitListing: true,
        };
      return pick.problem === "quantity"
        ? { reply: count }
        : {
            reply: ask,
            qty: pick.qty,
            foods: ("choices" in pick && pick.choices) || current,
            awaitListing:
              !!pick.explicit &&
              (!!("choices" in pick && pick.choices) ||
                (!!state.choiceTask &&
                  state.choiceTask.cartVersion === cart.version)) &&
              (!hint || hint.action === "add" || hint.action === "edit"),
          };
    }
    const qty = pick.qty ?? state.choiceTask?.quantity ?? state.qty ?? 1;
    if (
      (hint?.reference === "recommendation" &&
        state.suggestedId !== pick.dish.id) ||
      (hint?.action === "add" &&
        hint.target &&
        names.test(hint.target.toLowerCase()) &&
        !pick.dish.name
          .toLowerCase()
          .includes(hint.target.toLowerCase().match(names)![0])) ||
      (hint?.position != null && hint.position !== pick.index + 1) ||
      // "the second one" identifies a listing. A model's default count of one
      // cannot replace a previous explicit quantity when no new count was spoken.
      (hint?.quantity != null &&
        hint.quantity !== qty &&
        !(
          state.choiceTask &&
          pick.qty == null &&
          hint.quantity === 1 &&
          pick.pointed
        ))
    )
      return { reply: ambiguity, conflict: true };
    const waiting = state.choiceTask;
    const completing =
      !pick.edit &&
      !!waiting &&
      waiting.until > Date.now() &&
      waiting.cartVersion === cart.version &&
      waiting.ids.includes(pick.dish.id) &&
      (pick.pointed ||
        /^(?:choose|select|pick|i choose|let's go with) /i.test(t));
    if (waiting && waiting.cartVersion !== cart.version)
      return {
        reply: tr(
          "Your cart changed. Please choose again.",
          "कार्ट बदल गया है। फिर से चुनें।",
          "Cart badal gaya. Phir se chuno.",
        ),
      };
    const commitment =
      /^(?:(?:ok(?:ay)?|please)[, ]+)?(?:let['’]s )?go with [\p{L}\p{M} ]+[.!]*$/iu.test(
        raw,
      ) &&
      !!evidence?.named &&
      !evidence.problem &&
      !parsed.negated &&
      !parsed.fuzzy &&
      !parsed.question &&
      !parsed.issues.length &&
      !state.pending &&
      !returnToList &&
      !pick.edit &&
      !hint?.ambiguous &&
      (!hint ||
        (hint.action === "none" &&
          ["search", "recommend"].includes(hint.intent)) ||
        (hint.intent === "action" && hint.action === "add")) &&
      !/\b(?:maybe|if|would|might|instead|not|never|should|or|unless)\b/i.test(
        raw,
      );
    if (
      commitment &&
      (!waiting ||
        (waiting.until > Date.now() && waiting.ids.includes(pick.dish.id)))
    ) {
      const quantity = pick.qty ?? waiting?.quantity ?? 1;
      return {
        operation: { kind: "add", id: pick.dish.id, quantity },
        qty: quantity,
      };
    }
    if (!pick.explicit && !completing) {
      const label =
        qty +
        " × " +
        pick.dish.name +
        " · " +
        pick.dish.restaurant +
        " · ₹" +
        qty * pick.dish.price;
      return {
        qty,
        foods: [pick.dish],
        reply:
          label +
          ". " +
          tr(
            "Say “add that” to put it in your cart.",
            "कार्ट में जोड़ने के लिए “add that” कहें।",
            "Cart mein daalne ke liye “add that” bolo.",
          ),
      };
    }
    if (
      hint &&
      (hint.ambiguous ||
        hint.intent !== "action" ||
        !["add", "edit"].includes(hint.action))
    )
      return { reply: ambiguity, conflict: true };
    return {
      operation: {
        kind: "add",
        id: pick.dish.id,
        quantity: qty,
        earlier: returnToList,
      },
      qty,
    };
  }
  if (
    /\b(?:to|too) (?:quantity|qty|portions?)\b/i.test(raw) &&
    /\b(?:add|order|place)\b/i.test(raw)
  )
    return { reply: count };
  // Never rewrite a shopping request with unknown limits as an unrestricted search.
  const unconstrained =
    !parsed.limits.amount &&
    !parsed.limits.minutes &&
    !parsed.limits.diet &&
    !parsed.limits.exclude.length &&
    !parsed.negated &&
    !/\d|₹|allerg|without|under|avoid|बिना/i.test(raw);
  const read = (query: string) => ({ query, readOnly: true });
  if (
    unconstrained &&
    /^(?:aaj )?kuch+h? (?:ach+h?a|accha|badhiya|badiya|mast)(?: kha+ne ko| kha+na)?(?: hoga| hai| dikhao| batao| milega| suggest karo)?[?.!]*$/i.test(
      raw,
    )
  )
    return read("suggest food");
  if (
    hint?.intent === "track" &&
    !/\b(place|confirm|add|cancel|order it)\b/i.test(raw)
  )
    return {
      operation: { kind: "track", id: state.orderRef?.id },
      readOnly: true,
    };
  if (hint?.intent === "history" && !personalRequest(raw))
    return { operation: { kind: "history" }, readOnly: true };
  if (
    unconstrained &&
    (hint?.intent === "weather" ||
      (/\b(?:wheather|weather|mausam)\b|मौसम/i.test(raw) &&
        /food|eat|have|suggest|kha|खा|सुझा/i.test(raw)))
  )
    return read("what should i eat in this weather");

  if (
    unconstrained &&
    !parsed.entities.dish &&
    !parsed.action.quantity &&
    !parsed.limits.spicy &&
    !parsed.limits.mild
  ) {
    if (hint?.intent === "compare" && hint.comparison && current.length)
      return [
        "cheapest",
        "fastest",
        "highest rated",
        "most expensive",
        "mildest",
        "spiciest",
      ].includes(hint.comparison)
        ? {
            operation: { kind: "compare", comparison: hint.comparison },
            readOnly: true,
          }
        : read(hint.comparison);
    if (
      hint?.intent === "details" &&
      hint.position &&
      current[hint.position - 1] &&
      hint.position <= 3 &&
      ordinal(t) == null
    )
      return {
        operation: { kind: "details", position: hint.position },
        readOnly: true,
      };
    if (
      hint?.intent === "recommend" &&
      !hint.craving &&
      !hint.target &&
      !personalRequest(raw) &&
      parsed.primary === "unknown"
    )
      return read("suggest food");
  }
  // A misspelled directive can start a read-only lookup, never an add.
  const request = orderEvidence(raw);
  if (
    !current.some(
      (d) =>
        parsed.entities.dish &&
        d.name.toLowerCase().includes(parsed.entities.dish),
    ) &&
    parsed.entities.dish &&
    ((request?.explicit && request.named) ||
      /\b(?:oerder|ordr|oder|ordar)\b/i.test(raw)) &&
    unconstrained &&
    !parsed.restaurant &&
    !parsed.limits.spicy &&
    !parsed.limits.mild &&
    /\b(?:ko|karo|krdo|oerder|ordr|oder|ordar)\b|ऑर्डर|आडर|ओर्डर|ओडर/i.test(raw)
  ) {
    return {
      ...read("show " + parsed.entities.dish),
      freshCategory: true,
      awaitListing:
        !!request?.explicit && !parsed.fuzzy && !/आडर|ओर्डर|ओडर/u.test(raw),
    };
  }
  if (
    (hint?.ambiguous && hint.intent === "action") ||
    hint?.intent === "clarify"
  )
    return { reply: current.length ? ask : ambiguity };
  if (
    hint?.intent === "action" &&
    hint.quantity != null &&
    parsed.action.quantity != null &&
    hint.quantity !== parsed.action.quantity
  )
    return { reply: count, conflict: true };
  if (
    hint?.intent === "action" &&
    hint.position &&
    parsed.index != null &&
    parsed.index !== hint.position - 1
  )
    return { reply: ask, conflict: true };
  if (
    hint?.intent === "action" &&
    parsed.primary === "unknown" &&
    !/कर दो/.test(raw)
  )
    return { reply: current.length ? ask : ambiguity };
  if (
    /^(?:hi[, ]+)?i (?:would like|want) to order something (?:spicy|mild|light|sweet)[.!]*$/i.test(
      raw,
    )
  )
    return read(raw.replace(/^.*?something /i, "show something "));
  if (
    /^(?:हाई[, ]+)?(?:मेरे लिए )?कुछ (?:ओर्डर|ओडर|ऑर्डर) करो (तीखा|हल्का)[।! ]*$/.test(
      raw,
    )
  )
    return read("show something " + (raw.includes("तीखा") ? "spicy" : "mild"));
  if (/भर ?पेट/.test(raw) && unconstrained && !imperative)
    return read("suggest something filling");
  const portions = /^(.+?),? (एक|दो|तीन|चार|पाँच|[0-9]{1,2}) कर दो[।! ]*$/.exec(
    raw,
  );
  if (portions) {
    const dish = parseTurn(
      portions[1]
        .replace(/,$/, "")
        .replace(/आलू (?:का )?परा[ठथ][ेा]/g, "aloo paratha"),
    ).canonical;
    const q =
      Number(portions[2]) ||
      ["", "एक", "दो", "तीन", "चार", "पाँच"].indexOf(portions[2]);
    if (q > 0 && dish === dish.match(names)?.[0])
      return read("show " + q + " " + dish);
  }
  if (
    /(?:ओडर|ओर्डर|ओरर|आडर)/.test(raw) ||
    (/ऑर्डर/.test(raw) && parsed.primary === "unknown")
  )
    return { reply: current.length ? ask : ambiguity };
  if (
    /^(?:search|look) for [a-z ]+\. (?:i think )?that (?:would be|sounds) (?:great|perfect|nice)[.! ]*$/i.test(
      raw,
    )
  )
    return read(raw.split(".")[0].replace(/^(?:search|look) for /i, "show "));
  // The model can narrow a read to user-provided words. It cannot manufacture a command.
  if (
    hint?.intent === "search" &&
    hint.target &&
    !hint.ambiguous &&
    unconstrained &&
    !parsed.entities.dish &&
    !parsed.limits.spicy &&
    !parsed.limits.mild &&
    !parsed.restaurant &&
    !parsed.action.quantity &&
    /^[\p{L}\p{M} '-]+$/u.test(hint.target) &&
    raw.toLowerCase().includes(hint.target.toLowerCase()) &&
    !/(order|cart|add|remove|clear|cancel|confirm|forget|replace|budget|allerg)/i.test(
      hint.target,
    )
  )
    return read("show " + hint.target);
  if (
    !current.length &&
    /^(?:yes[, ]+)?(?:order|add) (?:it|that|this)(?: one)?[.! ]*$/i.test(raw) &&
    cart.items.length
  )
    return {
      reply: tr(
        "Please say “checkout” to review the items already in your cart.",
        "कार्ट देखने के लिए “checkout” कहें।",
        "Cart review ke liye “checkout” bolo.",
      ),
    };
  if (
    imperative &&
    current.length &&
    !state.edit &&
    !state.swap &&
    !pick &&
    /\b(order|add|buy|get me)\b/.test(t) &&
    (parsed.index != null ||
      parsed.reference ||
      parsed.rank ||
      (parsed.entities.dish &&
        current.some((x) =>
          x.name.toLowerCase().includes(parsed.entities.dish!),
        )))
  )
    return { reply: ask, foods: current };
  return {
    readOnly:
      (!!hint && hint.intent !== "action") ||
      raw !== text.trim() ||
      (!imperative && !state.edit && !state.swap),
    query: raw,
  };
}
