import { cartDirective } from "../nlu/cart-directive";
import { localize } from "./conversational-replies";
import type { Language } from "./wording";
import type { State, MCP } from "./agent-types";
import type { Operation } from "./operation";
import type { Cart } from "../../../shared/types/cart";
import { freshness } from "./state";
import { hash } from "../../infrastructure/security/digest";

export function cartKey(c: Cart) {
  return hash(
    JSON.stringify([
      c.version,
      c.group,
      c.host,
      c.locked,
      c.total,
      c.items.map((x) => [x.id, x.quantity, x.member, x.mine]).sort(),
    ]),
  );
}
type Decision = {
  operation?: Operation;
  reply?: string;
  phase?: string;
  pending?: State["removal"];
  snapshot?: Cart;
};
const yes =
  /^(?:yes|yes please|haan|han|हाँ|हां|जी हाँ|confirm|yes clear (?:it|cart)|हाँ,? कार्ट खाली करो)[. !।]*$/i;
export async function resolveControl(
  text: string,
  s: State,
  m: MCP,
  lang: Language,
  uncertain = false,
): Promise<Decision | undefined> {
  const tr = localize(lang);
  const action = cartDirective(text);
  const pending = s.removal;
  const confirming = pending && yes.test(text.trim());
  if (uncertain)
    return {
      reply: tr(
        "I’m not sure I heard you correctly. Check the text and send it again. I haven’t changed anything.",
        "आवाज़ साफ़ नहीं थी। टेक्स्ट जाँचकर दोबारा भेजें। मैंने कोई बदलाव नहीं किया।",
        "Awaaz clear nahi thi. Text check karke phir bhejo. Kuch nahi badla.",
      ),
    };
  if (
    s.quantityChoice &&
    /^(?:total|in total|total hi|bas|कुल|कुल मिलाकर|more|additional|aur|और)[. !।]*$/i.test(
      text.trim(),
    )
  ) {
    const q = s.quantityChoice,
      snapshot = (await m.call("view_cart")).cart;
    const line = snapshot.items.find((x) => x.id === q.id && x.mine);
    if (!line || q.version !== snapshot.version || q.until <= Date.now())
      return {
        snapshot,
        reply: tr(
          "Please review the changed cart.",
          "कार्ट फिर जाँचें।",
          "Cart phir se check karo.",
        ),
      };
    const more = /^(?:more|additional|aur|और)/i.test(text.trim());
    return {
      snapshot,
      operation: {
        kind: "edit",
        id: q.id,
        quantity: q.count + (more ? line.quantity : 0),
      },
    };
  }
  if (
    pending &&
    !confirming &&
    /^(?:no|nahi|nahin|cancel|नहीं|रुको)[. !।]*$/i.test(text.trim())
  )
    return {
      reply: tr(
        "I left your cart unchanged.",
        "मैंने कार्ट नहीं बदला।",
        "Cart nahi badla.",
      ),
    };
  if (action === "review") return { operation: { kind: "review" } };
  const unclearCancel =
    /^(?:order )?cancel (?:kar di|kar diya|kiya|hua|ho gaya)[?.! ]*$/i.test(
      text.trim(),
    );
  const stopCheckout =
    /^(?:(?:current )?checkout,? cancel it|cancel (?:the |my |current )?checkout)[.! ]*$/i.test(
      text.trim(),
    );
  if (stopCheckout && s.pending)
    return {
      phase: "checkout-stopped",
      reply: tr(
        "Checkout stopped. Your cart is unchanged.",
        "चेकआउट रोक दिया है। कार्ट नहीं बदला।",
        "Checkout rok diya. Cart wahi hai.",
      ),
    };
  if (stopCheckout && !s.pending)
    return {
      phase: "cancel-clarify",
      reply: tr(
        "There is no active checkout. No order was cancelled. Check Orders for the latest status.",
        "अभी चेकआउट नहीं चल रहा है। कोई ऑर्डर रद्द नहीं हुआ।",
        "Abhi checkout nahi chal raha. Koi order cancel nahi hua.",
      ),
    };
  if (action === "cancel" || unclearCancel) {
    if (
      !s.pending &&
      !s.removal &&
      s.orderRef &&
      s.orderRef.until > Date.now() &&
      s.tracking?.revision === s.orderRef.revision &&
      !s.options?.length
    ) {
      if (unclearCancel)
        return {
          phase: "cancel-clarify",
          reply:
            "Aap abhi wala order cancel karna chahte hain? Cancel karne ke liye “cancel it” boliye. Abhi kuch cancel nahi hua.",
        };
      return { operation: { kind: "cancel", id: s.orderRef.id } };
    }
    return {
      reply: tr(
        "Do you mean an order or the current checkout? Nothing was cancelled.",
        "ऑर्डर रद्द करना है या चेकआउट रोकना है? अभी कुछ रद्द नहीं हुआ।",
        "Order cancel karna hai ya checkout rokna hai? Kuch cancel nahi hua.",
      ),
    };
  }
  if (!action && !confirming) return;
  const snapshot = (await m.call("view_cart")).cart;
  const mine = snapshot.items.filter((d) => d.mine);
  const scope = snapshot.host ? snapshot.items : mine;
  if (pending && confirming) {
    if (
      pending.revision !== s.tracking?.revision ||
      pending.until <= Date.now() ||
      cartKey(snapshot) !== pending.key
    )
      return {
        snapshot,
        reply: tr(
          "That request expired or the cart changed. Please review it again.",
          "समय बीत गया या कार्ट बदल गया। कृपया फिर जाँचें।",
          "Cart badla ya time khatam hua. Phir se check karo.",
        ),
      };
    return { operation: { kind: "clear" }, snapshot };
  }
  if (!scope.length)
    return {
      snapshot,
      reply: tr(
        snapshot.group
          ? "No items of yours remain in this cart."
          : "Your cart is empty.",
        "कार्ट में आपका कोई आइटम नहीं है।",
        "Cart mein aapka koi item nahi hai.",
      ),
    };
  if (action === "complaint") {
    const items = scope.map((d) => d.quantity + " × " + d.name).join(", ");
    return {
      snapshot,
      phase: "complaint",
      reply:
        tr(
          "I checked your cart. It still contains ",
          "मैंने कार्ट जाँचा। अभी भी इसमें है ",
          "Cart check kiya. Abhi bhi hai ",
        ) +
        items +
        ". " +
        (scope.length === 1 && mine.length === 1
          ? tr(
              "Say “remove it” to take it out.",
              "इसे हटाने के लिए “इसे हटा दो” कहें।",
              "Hatane ke liye “isko hata do” bolo.",
            )
          : tr("Which item should I remove?", "किसे हटाऊँ?", "Kisko hataun?")),
    };
  }
  if (action === "remove") {
    const item = s.focus
      ? mine.find((x) => x.id === s.focus)
      : snapshot.items.length === 1
        ? mine[0]
        : mine.find((x) => x.id === s.ref && s.topic === "cart");
    if (!item)
      return {
        snapshot,
        reply: tr(
          "Which of your items should I remove?",
          "आपका कौन सा आइटम हटाऊँ?",
          "Kaunsa item hataun?",
        ),
      };
    return { snapshot, operation: { kind: "remove", id: item.id } };
  }
  const group = snapshot.group && snapshot.host;
  return {
    snapshot,
    phase: "clear-confirm",
    pending: {
      revision: (s.tracking?.revision ?? 0) + 1,
      key: cartKey(snapshot),
      until: Date.now() + freshness,
    },
    reply:
      scope.map((d) => d.quantity + " × " + d.name).join(", ") +
      " · ₹" +
      scope.reduce((total, d) => total + d.quantity * d.price, 0) +
      ". " +
      (group
        ? tr(
            "Clear everyone’s items from the group cart?",
            "ग्रुप कार्ट से सभी के आइटम हटाऊँ?",
            "Group cart se sabke items hataun?",
          )
        : tr(
            "Remove all your items from this cart?",
            "कार्ट से आपके सभी आइटम हटाऊँ?",
            "Cart se aapke saare items hataun?",
          )),
  };
}
