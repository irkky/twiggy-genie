import { discover } from "./discovery";
import { handleReplacement } from "./replacements";
import { localize } from "./conversational-replies";
import { invalidate } from "./state";
import { verified } from "./adaptation";
import {
  eligibleForWording,
  replyLanguage,
  safeInvitation,
  suggestionText,
} from "./wording";
import { personalReply } from "./personal";
import { lookup, presented, relatedOptions } from "./link";
import { sequence } from "./sequence";
import { affirm as yes } from "../nlu/parse";
import { browseIntent } from "./dialogue";
import { quantityChange } from "../nlu/actions";
import { prepareTurn, runTurn, type Prepared } from "./turn";
import type { Interpreter, Send } from "../nlu/contract";
import { browse } from "./browse";
import {
  smallTalk,
  clarify,
  answerQuestion,
  cartSummary,
  suggestion,
  noMatch,
} from "./conversation";
import { hindiReply } from "./hindi";
import { recovery, distinct } from "./recovery";
import { applyPreferences } from "./preferences";
import {
  followUp,
  names,
  resolveEdit,
  editCart,
  setQuantity,
} from "./follow-ups";
import type { Profile } from "../../../shared/types/profile";
import type { Message } from "../../../shared/types/message";
import type { Filters } from "../../../shared/types/food";
import { check } from "../../domain/problem";
import { allowed } from "../../domain/policies/dietary-policy";
import { cartActions } from "./cart-actions";
import type { State, MCP } from "./agent-types";
const hinglish =
  /\b(bhai|dikhao|chahiye|kuch|mera|mujhe|kaha|kar do|andar|haan|hata|khaana)\b/;
export async function respond(
  text: string,
  p: Profile,
  s: State,
  m: MCP,
  send: Send,
  interpret?: Interpreter,
  language?: "en" | "hi",
): Promise<Message> {
  const prepared = await prepareTurn(text, p, s, m, send, interpret);
  return executePrepared(prepared, text, p, s, m, language, !!interpret);
}
export async function executePrepared(
  prepared: Prepared,
  text: string,
  p: Profile,
  state: State,
  m: MCP,
  language?: "en" | "hi",
  interpret = false,
) {
  const lang = prepared.language ?? replyLanguage(text, language);
  const hindi = lang === "hi";
  const { turn } = prepared;
  let invitation = eligibleForWording(prepared)
    ? safeInvitation(turn.invitation, lang)
    : undefined;
  const msg = await runTurn(state, prepared, m, (s, tools) =>
    dispatch(
      prepared,
      text,
      p,
      s,
      tools,
      hindi ? "hi" : prepared.language ? "en" : language,
      invitation,
    ),
  );
  state.lastLanguage = lang;
  if (
    lang === "hinglish" &&
    msg.order &&
    msg.text.startsWith("Order placed with ")
  )
    msg.text =
      msg.order.summary.items[0].restaurant +
      " se ₹" +
      msg.order.summary.total +
      " ka order place ho gaya. Updates yahin milenge.";
  if (lang === "hinglish" && msg.text === "Order cancelled.")
    msg.text = "Order cancel ho gaya.";
  if (prepared.operation?.kind === "discover" && msg.phase !== "blocked")
    return msg;
  if (prepared.localized || msg.phase === "removed") return msg;
  if (msg.phase === "cancellation" && hindi && msg.order) {
    msg.text =
      hindiReply(msg, state, text) +
      " ऑर्डर की तैयारी शुरू होने से पहले ही उसे रद्द किया जा सकता है।";
    return msg;
  }
  if (msg.phase === "receipt" && hindi) {
    msg.text = "रसीद सेव करने के लिए इस ऑर्डर पर Download receipt चुनें।";
    return msg;
  }
  if (lang === "hinglish" && msg.preview && msg.phase === "confirm") {
    const c = msg.preview;
    msg.text =
      c.items.map((d) => d.quantity + " × " + d.name).join(", ") +
      " · " +
      c.items[0].restaurant +
      ". Total ₹" +
      c.total +
      ", delivery kareeb " +
      c.eta +
      " min mein. " +
      (c.total > c.budget
        ? "Ye ₹" + c.budget + " ke budget se zyada hai. "
        : "") +
      "Order confirm karun?";
  }
  if (hindi && !prepared.personal) msg.text = hindiReply(msg, state, text);
  if (
    msg.phase === "clarify" &&
    !prepared.plan.reply &&
    turn.objectives.length === 1 &&
    turn.issues.length === 1 &&
    ["uncertain request", "missing preference"].includes(turn.issues[0]) &&
    !turn.negated &&
    ["unknown", "search"].includes(turn.primary)
  ) {
    const choices = state.options?.length;
    msg.text = choices
      ? hindi
        ? "इनमें से किसके बारे में बताऊँ? नाम या नंबर बता दीजिए।"
        : lang === "hinglish"
          ? "Kaunsa wala? Naam ya number bata do."
          : "Which one caught your eye? You can use its name or number."
      : hindi
        ? "कुछ हल्का खाने का मन है या भरपेट?"
        : lang === "hinglish"
          ? "Kuch halka khana hai ya pet bhar ke?"
          : "Would you like a light bite or something more filling?";
  }
  if (
    state.learning?.miss?.repeated &&
    state.learning.miss.learnable &&
    msg.phase === "clarify"
  ) {
    msg.text = hindi
      ? "मैं यह नाम नहीं समझ पाया। सही डिश बताइए, जैसे “मेरा मतलब dosa था”।"
      : lang === "hinglish"
        ? "Naam samajh nahi aaya. Sahi dish batao, jaise “mera matlab dosa tha”."
        : "I’m still unsure which dish you mean. Say “I meant” followed by the dish name.";
  }
  if (verified(prepared.adapted, msg)) {
    const dish = prepared.adapted.dish;
    msg.text =
      (hindi
        ? "मैंने इसे " + dish + " समझा। "
        : lang === "hinglish"
          ? "Maine ise " + dish + " samjha. "
          : "I understood that as " + dish + ". ") + msg.text;
  }
  const suggest =
    msg.phase === "suggest" && msg.foods?.length && !msg.order && !msg.preview;
  if (suggest && prepared.compose && msg.foods) {
    invitation = prepared.personal
      ? safeInvitation(turn.invitation, lang)
      : await prepared.compose(msg.foods);
  }
  if (invitation && suggest && msg.foods) {
    if (!prepared.personal)
      msg.text = suggestionText(msg.foods[0], state.qty ?? 1, lang, invitation);
    msg.mode =
      turn.source === "hybrid"
        ? "Groq · interpretation + reply"
        : "Groq · reply";
  } else if (turn.failure && interpret)
    msg.mode =
      (turn.source === "hybrid" ? "Groq" : "Local") + " · " + turn.failure;
  else if (turn.source === "hybrid") msg.mode = "Groq · interpretation";
  else if (
    interpret &&
    ["invalid", "ungrounded", "ambiguous"].includes(turn.provider)
  )
    msg.mode = "Local · " + turn.provider + " interpretation";
  return msg;
}
async function dispatch(
  {
    language: detected,
    operation,
    readOnly,
    requestedOrder,
    turn,
    personal,
    compose,
    snapshot,
    refine: filling,
    omitted,
  }: Prepared,
  text: string,
  p: Profile,
  s: State,
  m: MCP,
  language: "en" | "hi" | undefined,
  invitation?: string,
): Promise<Message> {
  const t = turn.inferred?.comparison ?? turn.canonical;
  const mode = "Local";
  const say = (text: string, extra: Partial<Message> = {}): Message => ({
    role: "assistant",
    text,
    mode,
    ...extra,
  });
  if (turn.validation !== "valid") {
    s.pending = undefined;
    s.second = false;
    s.edit = undefined;
    s.swap = undefined;
    return say(clarify(turn, s.options?.length), { phase: "clarify" });
  }
  const hi =
    language !== "hi" &&
    (detected === "hinglish" ||
      replyLanguage(text, language) === "hinglish" ||
      hinglish.test(t));
  if (personal)
    return personalReply(
      personal,
      turn,
      p,
      s,
      m,
      detected ?? replyLanguage(text, language),
      snapshot,
      invitation,
      compose,
    );
  if (operation && operation.kind !== "confirm") {
    const { cart, select, preview, usual } = cartActions(
      p,
      s,
      m,
      hi,
      say,
      snapshot,
    );
    invalidate(s);
    s.swap = undefined;
    s.edit = undefined;
    s.awaiting = undefined;
    delete s.choiceTask;
    const op = operation;
    if (op.kind === "replace")
      return handleReplacement(
        op.request,
        text,
        p,
        s,
        m,
        await cart(),
        detected ?? replyLanguage(text, language),
        say,
        select,
      );
    if (op.kind === "discover") {
      const result = await discover(
        op,
        turn,
        s,
        p,
        await cart(),
        m,
        detected ?? "en",
      );
      return say(result.text, result);
    }
    if (op.kind === "refine") {
      const c = await cart();
      const result = await browse(
        t,
        browseIntent(t, s, c),
        s,
        c,
        p,
        m,
        undefined,
        turn.limits,
        s.qty,
      );
      return say(result.text, result);
    }
    if (op.kind === "remove" || op.kind === "clear") {
      const c = await cart();
      const tr = localize(detected ?? "en");
      const item =
        op.kind === "remove"
          ? c.items.find((d) => d.id === op.id && d.mine)
          : undefined;
      if (op.kind === "remove")
        check(item, "Please check which item to remove.");
      const current = item
        ? (await m.call("remove_from_cart", { dish_id: item.id })).cart
        : (await m.call("clear_cart")).cart;
      const remains = current.items.some((x) =>
        item ? x.mine && x.id === item.id : current.host || x.mine,
      );
      if (remains)
        return say(
          tr(
            "Some items remain. Check your cart.",
            "कुछ आइटम अभी भी कार्ट में हैं।",
            "Cart mein abhi bhi items hain.",
          ),
          { preview: current, phase: "removed" },
        );
      if (op.kind === "clear")
        Object.keys(s).forEach((k) => delete s[k as keyof State]);
      else s.ref = undefined;
      const label = item
        ? tr(
            "Removed " + item.name + ". ",
            item.name + " हटा दिया। ",
            item.name + " hata diya. ",
          )
        : "";
      return say(
        label +
          (current.items.length
            ? tr("Remaining total ₹", "बाकी कुल ₹", "Baaki total ₹") +
              current.total +
              "."
            : tr(
                "Your cart is empty.",
                "आपका कार्ट खाली है।",
                "Cart ab khaali hai.",
              )),
        { preview: current, phase: "removed" },
      );
    }
    if (op.kind === "add") {
      if (op.earlier && s.earlier) {
        s.options = s.earlier.options;
        s.display = {
          revision: s.tracking?.revision ?? 0,
          until: s.earlier.until,
        };
        s.suggestedId = s.earlier.suggestedId;
      }
      const picked = s.options?.find((d) => d.id === op.id);
      if (!picked || !s.display || s.display.until <= Date.now())
        return say("Please request fresh options before adding it.", {
          phase: "clarify",
        });
      return select(picked, op.quantity);
    }
    if (op.kind === "edit") {
      const c = await cart(),
        line = c.items.find((d) => d.mine && d.id === op.id);
      check(line, "The cart changed. Please review it again.");
      return setQuantity({ p, s, m, c, say, preview }, line, op.quantity);
    }
    if (op.kind === "review") return preview(undefined, await cart());
    if (op.kind === "cart") {
      const c = await cart();
      return say(cartSummary(c, hi), c.items.length ? { preview: c } : {});
    }
    if (op.kind === "reorder")
      return usual(await cart(), true, undefined, op.id);
    if (op.kind === "track" || op.kind === "receipt" || op.kind === "history") {
      const order = op.id
        ? (await m.call("track_order", { order_id: op.id })).order
        : (await m.call("get_order_history")).orders[0];
      if (!order) return say("You have no orders to check yet.");
      if (op.kind === "receipt")
        return say(
          hi
            ? "Receipt ke liye Download receipt chuno."
            : "Choose Download receipt on this order to save a copy.",
          { order, phase: "receipt" },
        );
      const current =
        op.kind === "track" && !op.id
          ? (await m.call("track_order", { order_id: order.order_id })).order
          : order;
      return say(
        "Order #" +
          current.order_id.slice(0, 8) +
          " is " +
          current.status.toLowerCase().replaceAll("_", " ") +
          ".",
        { order: current },
      );
    }
    if (op.kind === "details" || op.kind === "compare") {
      if (op.kind === "details") s.focus = s.options?.[op.position - 1]?.id;
      const response = answerQuestion(
        op.kind === "details"
          ? op.question === "allergens"
            ? "what allergens are listed for that"
            : op.question === "spice"
              ? "how spicy is that"
              : "tell me about that"
          : op.comparison,
        s,
        await cart(),
        undefined,
        hi,
      );
      return response
        ? say(response)
        : say("Which dishes should I compare?", { phase: "clarify" });
    }
  }
  const [first, second] = turn.objectives;
  if (
    turn.objectives.length === 2 &&
    ["search", "recommend"].includes(first.id) &&
    !first.entities.restaurant &&
    !first.parsed.fuzzy &&
    !first.entities.serving &&
    !turn.action.quantity &&
    ((second.id === "compare" &&
      second.parsed.rank &&
      /^(?:(?:tell me|find|show me) )?(?:the )?(?:cheapest|fastest|quickest|mildest|spiciest|highest rated)(?: one)?[.!? ]*$/.test(
        second.parsed.canonical,
      )) ||
      (second.id === "details" &&
        /^compare (them|these|those)[.!? ]*$/.test(second.parsed.canonical)))
  ) {
    s.pending = undefined;
    s.edit = undefined;
    const cart = snapshot ?? (await m.call("view_cart")).cart;
    const plan = browseIntent(t, s, cart, first.entities.dish);
    const result = await browse(
      t,
      { ...plan, fresh: true, rank: second.parsed.rank },
      s,
      cart,
      p,
      m,
      first.entities.dish,
      first.limits,
    );
    if (second.id === "details" && result.foods?.length)
      result.text = answerQuestion("compare these", s, cart) ?? result.text;
    return say(result.text, result);
  }
  if (turn.objectives.length > 1 || turn.primary === "capability") {
    s.pending = undefined;
    s.second = false;
    s.swap = undefined;
    s.edit = undefined;
    if (turn.primary === "capability" && turn.objectives.length === 1) {
      const info = /cancel/.test(t)
        ? "Open Orders to check cancellation availability."
        : /remove|delete|clear|empty|hata/.test(t)
          ? "Use the bin beside a dish to remove it, or Clear cart for all items."
          : "You can manage items in your cart and review the total before confirming.";
      return say(info + " I haven’t changed anything.", {
        phase: "capability",
      });
    }
    const result = await sequence(turn.objectives, p, s, m, language === "hi");
    return { ...result, mode };
  }
  const greeting = smallTalk(
    language && /^(namaste|namaskar|hello bhai)[.! ]*$/.test(t) ? "hello" : t,
    p.city,
  );
  const clarification = s.edit;
  s.edit = undefined;
  const { cart, preview, select, usual } = cartActions(
    p,
    s,
    m,
    hi,
    say,
    snapshot,
  );
  if (turn.primary === "decline") {
    s.pending = undefined;
    s.second = false;
    s.swap = undefined;
    return say("Okay, I haven’t placed anything. Your cart is unchanged.");
  }
  // Only the unmodified message can authorize a pending order.
  const approved =
    !readOnly &&
    (operation?.kind === "confirm" ||
      yes.test(text.trim().toLowerCase()) ||
      /^(हाँ|हां|जी हाँ|जी हां|हाँ,? ऑर्डर कर दो|ऑर्डर पक्का करो)[।.! ]*$/.test(
        text.trim(),
      ));
  if (approved && s.pending) {
    if (
      s.approval &&
      (s.approval.until <= Date.now() ||
        (await cart()).version !== s.approval.version)
    ) {
      s.pending = undefined;
      return say("Your checkout changed or expired. Review your cart again.", {
        phase: "blocked",
      });
    }
    const track =
      s.trackAfterApproval ||
      (operation?.kind === "confirm" && operation.track);
    const r = await m.call("place_order", {
      confirmation_id: s.pending,
      accept_budget: true,
      confirm_high_value: !!s.second,
    });
    if (r.requires_second_confirmation) {
      s.second = true;
      s.trackAfterApproval = track;
      const c = await cart();
      return say(
        "This order is above ₹2,000. Please confirm again to spend ₹" +
          c.total +
          ".",
        { preview: c, phase: "again" },
      );
    }
    Object.keys(s).forEach((k) => delete s[k as keyof State]);
    const placed = r.order;
    if (placed && track) {
      try {
        const { order } = await m.call("track_order", {
          order_id: placed.order_id,
        });
        return say(
          "Order placed for ₹" +
            placed.summary.total +
            ". Order #" +
            order.order_id.slice(0, 8) +
            " is " +
            order.status.toLowerCase().replaceAll("_", " ") +
            ".",
          { order, phase: "tracking" },
        );
      } catch {
        return say(
          "Order placed. Live tracking is unavailable. Check Orders for updates.",
          { order: placed },
        );
      }
    }
    return say(
      placed
        ? "Order placed with " +
            placed.summary.items[0].restaurant +
            " for ₹" +
            placed.summary.total +
            ". I’ll keep you updated here."
        : "Order placed! I’ll keep you updated here.",
      { order: placed },
    );
  }
  s.pending = undefined;
  s.second = false;
  if (greeting) return say(greeting);
  if (
    /\b(don.t|do not|never|mat karo)\b.*\b(cancel|clear|empty|place|order|add|remove|replace|swap)\b/.test(
      t,
    )
  )
    return say("Okay, I haven’t changed your cart or orders.");
  if (
    /^(can i|how (can|do) i|what happens if i|should i|is it possible to) (cancel|clear|empty)\b/.test(
      t,
    )
  )
    return say(
      t.includes("cancel")
        ? "Open Orders to check whether cancellation is still available. I haven’t cancelled anything."
        : "Use Clear cart to remove your items. I’ve left your cart as it is.",
    );
  if (turn.primary === "track" || turn.primary === "cancel") {
    const orderId =
      requestedOrder ??
      (operation?.kind === "cancel"
        ? operation.id
        : turn.primary === "cancel" &&
            s.orderRef?.revision === s.tracking?.revision &&
            s.orderRef &&
            s.orderRef.until > Date.now()
          ? s.orderRef.id
          : undefined);
    const history = !orderId ? (await m.call("get_order_history")).orders : [];
    const active = history.filter(
      (x) => !["CANCELLED", "DELIVERED"].includes(x.status),
    );
    if (turn.primary === "cancel" && !orderId && active.length > 1)
      return say(
        "You have more than one active order. Choose the order in Orders before cancelling.",
        { phase: "clarify" },
      );
    const o = orderId ? { order_id: orderId } : (active[0] ?? history[0]);
    if (!o) return say("You have no orders to track yet.");
    const cancel =
      operation?.kind === "cancel" ||
      /^(?:please )?(?:cancel (?:my |the )?order|order cancel)(?: please| kar do)?[.! ]*$/.test(
        t,
      );
    if (cancel) {
      const latest = orderId
        ? (await m.call("track_order", { order_id: o.order_id })).order
        : "status" in o
          ? o
          : undefined;
      if (latest && !["PLACED", "ACCEPTED"].includes(latest.status)) {
        return say(
          "This order is " +
            latest.status.toLowerCase().replaceAll("_", " ") +
            ". Cancellation is only available before preparation begins.",
          { order: latest, phase: "cancellation" },
        );
      }
    }
    const { order } = await m.call(cancel ? "cancel_order" : "track_order", {
      order_id: o.order_id,
    });
    return say(
      cancel
        ? "Order cancelled."
        : (requestedOrder
            ? "Order #" + o.order_id.slice(0, 8) + " is "
            : "Your latest order is ") +
            order.status.toLowerCase().replaceAll("_", " ") +
            ".",
      { order },
    );
  }
  if (
    /^(?:please )?(?:clear|empty) (?:my |the )?cart(?: please)?[.! ]*$/.test(t)
  ) {
    return say("Please review the cart and confirm before clearing it.", {
      phase: "clarify",
    });
  }
  const { cart: intent, index } = turn;
  if (
    /^(?:that|this|tell me about that|tell me about this)[.!? ]*$/.test(t) &&
    !s.options?.length &&
    s.topic !== "cart"
  )
    return say(
      "Which dish do you mean? Ask for fresh choices or name a dish.",
      { phase: "clarify" },
    );
  const c = snapshot ?? (await cart());
  const named = turn.entities.dish;
  const contextual = presented(turn, s);
  const contextualResult = await relatedOptions(turn, contextual, s, c, m, p);
  if (contextualResult) return say(contextualResult.text, contextualResult);
  if (
    turn.reference === "focus" &&
    named &&
    !turn.fuzzy &&
    /\b(?:this|that) /.test(t) &&
    !s.options?.some((d) => d.name.toLowerCase().includes(named))
  )
    return say("Which displayed dish do you mean?", { phase: "clarify" });
  if (
    turn.index != null &&
    named &&
    contextual &&
    !contextual.name.toLowerCase().includes(named)
  )
    return say(
      "That position refers to a different dish. Which one did you mean?",
      { phase: "clarify" },
    );
  const plan = browseIntent(t, s, c, named);
  if (intent === "history") {
    const last = (await m.call("get_order_history")).orders[0];
    if (!last)
      return say("You don’t have any past orders yet. Your cart is unchanged.");
    return say(
      "Your last order was from " +
        last.summary.items[0].restaurant +
        " for ₹" +
        last.summary.total +
        ". Its status is " +
        last.status.toLowerCase().replaceAll("_", " ") +
        ".",
      { order: last },
    );
  }
  if (intent === "previousCart" || intent === "inspectPrevious") {
    if (!c.items.length)
      return say(
        "Your current cart is empty. I can’t restore a discarded cart. Say “show my last order” to check your order history.",
        { phase: "clarify" },
      );
    if (intent === "previousCart") {
      const result = await preview();
      return {
        ...result,
        text: "I can review the cart you have now. " + result.text,
      };
    }
  }
  if (intent === "review" && !plan.rank) return preview(undefined, c);
  if ((intent === "inspect" || intent === "inspectPrevious") && !plan.rank) {
    s.topic = "cart";
    s.focus = undefined;
    return say(cartSummary(c, hi), c.items.length ? { preview: c } : {});
  }
  if (
    /^(?:start over|reset (?:the )?(?:search|filters)|new search|forget (?:the )?(?:search|filters))[.! ]*$/.test(
      t,
    )
  ) {
    const { exclude_allergens, diet } = s.filters ?? {};
    Object.keys(s).forEach((k) => delete s[k as keyof State]);
    s.filters = { exclude_allergens, diet };
    s.city = p.city;
    return say(
      "I’ve reset the search and kept your dietary restrictions and cart. What would you like to find?",
    );
  }
  if (
    (turn.limits.removeBudget || turn.limits.removeTime) &&
    !turn.entities.dish &&
    !turn.entities.cuisine &&
    !turn.restaurant
  ) {
    const previous = s.filters;
    applyPreferences(turn.limits, s);
    s.filters = {
      ...s.filters,
      query: previous?.query,
      cuisine: previous?.cuisine,
      restaurant_id: previous?.restaurant_id,
    };
    s.browse = undefined;
    return say(
      "I’ve cleared that search limit. Your saved preferences still apply." +
        (previous?.query
          ? " Say “show more” to see more matches."
          : " What should I look for?"),
    );
  }
  if (approved && s.topic === "cart") return preview(undefined, c);
  const pick = index != null;
  if (
    pick &&
    !s.edit &&
    !turn.question &&
    !turn.rank &&
    !turn.action.edit &&
    !/^(?:(?:please )?(?:add|order|get me|i.ll take|choose|pick) )?(?:the )?(?:first|second|third|1st|2nd|3rd)(?: one| wala| wali| option| dish)?(?: please)?[.! ]*$/.test(
      t,
    )
  ) {
    if (contextual && /^(show|describe|tell me|explain)\b/.test(t)) {
      s.focus = contextual.id;
      return say(answerQuestion("tell me about that", s, c) ?? contextual.name);
    }
    return say("Do you want details or should I add that dish?", {
      phase: "clarify",
    });
  }
  const nextFilter =
    (s.browse ||
      s.topic === "cart" ||
      (c.items.length && !s.options?.length)) &&
    !named &&
    !turn.entities.cuisine &&
    /^(?:only |make it |something )?(mild|spicy|vegetarian|veg|jain|light|under|within|below|no|without|avoid|up to|budget)\b/.test(
      t,
    );
  if (
    filling ||
    (s.topic === "offers" &&
      !turn.restaurant &&
      !named &&
      !turn.entities.cuisine &&
      (turn.primary === "refine" ||
        (turn.primary === "search" &&
          (turn.limits.minutes ||
            turn.limits.diet ||
            turn.limits.amount ||
            turn.limits.mild ||
            turn.limits.spicy))) &&
      !/\b(add|order|buy|remove|replace|swap|dinner|breakfast|lunch|snack)\b/.test(
        t,
      )) ||
    (plan.browse && !turn.restaurant) ||
    (nextFilter && !/\b(order|add|replace|remove|swap)\b/.test(t))
  ) {
    const result = await browse(
      t,
      plan,
      s,
      c,
      p,
      m,
      named,
      turn.limits,
      filling ? s.qty : turn.action.quantity,
    );
    if (result.foods?.length && !omitted && hi)
      result.text = suggestion(result.foods, s.qty ?? 1, true);
    if (omitted)
      result.text =
        "I’ll skip dishes named “" +
        omitted +
        "”. I can’t verify every ingredient. " +
        result.text;
    return say(result.text, result);
  }
  const aboutCart =
    plan.cart ||
    (s.topic === "cart" &&
      !/\b(these|those|suggestions|options|shown|listed)\b/.test(t));
  const answer = answerQuestion(
    t,
    aboutCart ? { ...s, options: undefined } : s,
    c,
    named,
    hi,
  );
  if (answer) {
    if (aboutCart) {
      s.topic = "cart";
      s.focus = undefined;
    } else if (s.options?.length) s.topic = "offers";
    if (
      !aboutCart &&
      plan.rank &&
      s.focus &&
      /^(?:please )?(?:add|order|get me) (?:the )?/.test(t) &&
      !/\b(not|don.t|never|without|avoid)\b/.test(t)
    ) {
      const selected = s.options?.find((d) => d.id === s.focus);
      if (selected) return select(selected, s.qty ?? 1);
    }
    const choice = s.options?.find((x) => x.id === s.focus);
    if (
      hi &&
      choice &&
      !aboutCart &&
      /I’d pick|That’s |Going by rating/.test(answer)
    )
      return say(
        choice.name +
          " (" +
          choice.rating.toFixed(1) +
          "/5) " +
          choice.restaurant +
          " se ₹" +
          choice.price * (s.qty ?? 1) +
          " mein. Delivery lagbhag " +
          choice.eta +
          " minute mein.",
      );
    return say(answer);
  }
  if (
    /^(why|which|is|does|what|how|are|can i)\b/.test(t) &&
    !/usual|last order/.test(t) &&
    /\b(cancel|clear|empty|place|order|remove|replace|swap|first|second|third)\b/.test(
      t,
    )
  )
    return say(
      "I haven’t changed anything. Would you like to see your cart or browse dishes?",
      { phase: "clarify" },
    );
  if (
    /^(?:i meant |actually )?(?:the )?(?:option |number |#)?[123][.! ]*$/.test(
      t,
    ) &&
    s.options?.length &&
    index == null &&
    !s.edit
  ) {
    const choice = s.options[Number(t.match(/[123]/)?.[0]) - 1];
    if (!choice)
      return say("Which of the displayed dishes would you like?", {
        phase: "clarify",
      });
    s.focus = choice.id;
    return say(
      "You picked " +
        choice.name +
        " from " +
        choice.restaurant +
        ". Say “add that” to put it in your cart.",
    );
  }
  const previous = s.filters;
  const { description, max, mins } = applyPreferences(turn.limits, s);
  if (/\b(don.t|do not|never|mat karo|cancel)\b/.test(t))
    return say("Okay, I’ve left your cart unchanged.");
  const focused = s.options?.find((d) => d.id === s.focus);
  if (
    focused &&
    /^(?:please )?(?:replace|swap|switch) (?:it|this|my item) (?:with|for|to) (?:that|this|it)(?: one)?[.! ]*$/.test(
      t,
    )
  ) {
    const mine = c.items.filter((x) => x.mine);
    if (mine.length !== 1)
      return say("Which cart item would you like to replace?", {
        phase: "clarify",
      });
    s.swap = mine[0].id;
    try {
      return await select(focused, mine[0].quantity);
    } finally {
      s.swap = undefined;
    }
  }
  if (
    focused &&
    /^(?:please )?(?:add|order|get me|i.ll take|i.ll have) (?:it|that|this)(?: one)?(?: please)?[.! ]*$/.test(
      t,
    )
  )
    return select(focused, s.qty ?? 1);
  const resume = resolveEdit(clarification, c, t, named, index);
  const request = resume && clarification ? clarification.request : description;
  const action = resume ? followUp(request) : quantityChange(turn.action);
  const { quantity, edit } = action;
  if (quantity != null && (quantity < 1 || quantity > 99))
    return say("Please choose a quantity between 1 and 99.", {
      phase: "clarify",
    });
  if (turn.primary === "repeat") {
    return usual(
      c,
      /\b(order|add|get me|reorder|repeat|same as last|i.ll have)\b/.test(t) &&
        !/\b(show|what|suggest|which)\b/.test(t),
      quantity,
    );
  }
  if (
    named &&
    !turn.entities.serving &&
    !turn.fuzzy &&
    !turn.restaurant &&
    !edit &&
    !pick &&
    s.options?.length &&
    !/show|suggest|find|from |recommend/.test(t)
  ) {
    const choices = s.options.filter((d) =>
      d.name.toLowerCase().includes(named),
    );
    if (
      contextual &&
      choices.includes(contextual) &&
      (choices.length === 1 || turn.reference === "focus") &&
      (t === named ||
        t === "the " + named ||
        /\b(add|order|take|have)\b/.test(t))
    )
      return select(contextual, quantity ?? s.qty ?? 1);
  }
  if (
    s.options?.length &&
    !s.swap &&
    (s.topic === "offers" || !c.items.length) &&
    !pick &&
    edit &&
    quantity
  ) {
    s.qty = quantity;
    if (s.options.length === 1)
      return say(
        "I’ll use " +
          quantity +
          " × " +
          s.options[0].name +
          ". Say “add that” to put it in your cart.",
        { phase: "clarify", foods: s.options },
      );
    return say("Which dish would you like " + quantity + " of?", {
      foods: s.options,
      phase: "clarify",
    });
  }
  if (
    s.options?.length &&
    !action.swap &&
    !/remove|hata/.test(t) &&
    (pick || /^(add|order) (it|that|this)\b/.test(t))
  ) {
    const n = index ?? 0;
    if (!pick && s.options.length > 1)
      return say(
        s.options.length === 2
          ? "Would you like the first or the second dish?"
          : "Which dish would you like, the first, second or third?",
        {
          foods: s.options,
          phase: "clarify",
        },
      );
    const d = s.options[n];
    if (
      d &&
      turn.entities.serving &&
      !d.name.toLowerCase().endsWith("(" + turn.entities.serving + ")")
    )
      return say(
        "That option is a different size. Which portion should I find?",
        { phase: "clarify" },
      );
    if (!d)
      return say("Which of the listed dishes would you like?", {
        phase: "clarify",
      });
    return select(d, quantity ?? s.qty ?? 1);
  }
  if (approved)
    return c.items.length
      ? preview()
      : say("What would you like to add first?", { phase: "clarify" });
  let q = quantity || 1;
  let f: Filters = { ...s.filters };
  const answeringSwap =
    s.swap &&
    !s.options &&
    named &&
    !edit &&
    !/show|suggest|recommend|find/.test(t);
  if (answeringSwap && !c.items.some((x) => x.mine && x.id === s.swap)) {
    s.swap = undefined;
    return say("Your cart changed. Which dish should I replace?", {
      phase: "clarify",
    });
  }
  if (answeringSwap) {
    action.target = t;
    action.source = "";
    action.swap = true;
    s.ref = s.swap;
  }
  s.swap = undefined;
  if (edit || answeringSwap) {
    const result = await editCart({
      p,
      s,
      m,
      c,
      request,
      action,
      resume,
      say,
      preview,
    });
    if ("role" in result) return result;
    f = result.filters;
    q = result.quantity;
  } else {
    const refine =
      previous &&
      !named &&
      !/from |dessert|sweet|chinese|indian|street food|seafood|healthy/.test(
        t,
      ) &&
      (turn.limits.removeTime ||
        turn.limits.removeBudget ||
        turn.limits.mild ||
        turn.limits.spicy ||
        max ||
        mins ||
        /\b(no|without|avoid|only|within|mild|spicy|vegetarian|jain)\b/.test(
          t,
        )) &&
      !/\b(order|add|get me|suggest|recommend|show)\b/.test(t);
    const { restaurant: specific, cuisine } = turn.entities;
    const dessert = !specific && !!cuisine && /dessert|sweet/.test(cuisine);
    const ai = turn.inferred;
    q = quantity ?? (refine ? s.qty : undefined) ?? 1;
    f = {
      ...f,
      query:
        specific ||
        (!dessert && named) ||
        (refine ? previous.query : ai?.query) ||
        undefined,
      cuisine: dessert
        ? "Desserts"
        : cuisine || (refine ? previous.cuisine : ai?.cuisine) || undefined,
    };
    if (
      (!refine &&
        !named &&
        !specific &&
        !cuisine &&
        !dessert &&
        !max &&
        !mins &&
        !/spicy|mild|vegetarian|\bveg\b|light|jain|dinner|lunch|breakfast|snack|recommend|suggest|veg |bhook|teekha|tikha/.test(
          t,
        ) &&
        !ai?.query &&
        !ai?.cuisine) ||
      /^(something nice|surprise me|hello|hi|hey)$/.test(t)
    ) {
      s.filters = { ...previous, ...s.filters };
      return say(
        s.options?.length
          ? "I’m not sure which option you mean. You can say “compare these”, “something cheaper”, or choose by number."
          : c.items.length
            ? "Would you like to review your cart, change a quantity, or find a different dish?"
            : "What should I search for? A dish, a budget or a delivery time will help.",
        {
          phase: "clarify",
        },
      );
    }
  }
  s.filters = f;
  s.topic = "offers";
  s.focus = undefined;
  s.browse = undefined;
  s.qty = q;
  const replace = c.items.find((x) => x.id === s.swap && x.mine);
  const room =
    (s.cap ??
      (q > 1 && f.query && /order|add|get me/.test(t) ? 100000 : p.budget)) -
    c.total +
    (replace ? replace.quantity * replace.price : 0);
  if (!s.swap && c.items.length) f.restaurant_id = c.items[0].restaurant_id;

  const dishTerm = s.swap
    ? f.query
    : (named ??
      (t.includes(" from ") ? undefined : f.query?.match(names)?.[1]));
  const exact =
    dishTerm && !/^(desserts?|sweet)$/.test(dishTerm)
      ? dishTerm.replace(/biryanis/g, "biryani")
      : undefined;
  const maxPrice = Math.min(s.unitCap ?? Infinity, Math.floor(room / q));
  const result = await lookup(
    m,
    turn,
    { ...f, max_price: maxPrice },
    exact ?? turn.inferred?.query,
    s,
    replace?.restaurant_id,
  );
  if (
    turn.entities.restaurant &&
    result.status === "unavailable" &&
    !result.places?.length
  ) {
    s.options = undefined;
    s.swap = undefined;
    return say(
      "That restaurant is unavailable for this cart. Would you like another restaurant?",
      { phase: "alternative" },
    );
  }
  if (result.places?.length)
    return say("Which restaurant did you mean? " + result.places.join(", "), {
      phase: "clarify",
    });
  const wantsChange =
    (action.swap || turn.primary === "add") && !/show|suggest|dikhao/.test(t);
  s.options =
    wantsChange && result.status === "ambiguous"
      ? result.foods.slice(0, 3)
      : distinct(result.foods);
  if (
    s.options.length &&
    wantsChange &&
    (((exact || turn.inferred?.query) && !result.selected) ||
      (turn.restaurant && !exact))
  ) {
    return say("Which dish and portion did you mean? Your cart is unchanged.", {
      foods: s.options,
      phase: "clarify",
    });
  }
  if (!s.options.length) {
    const reason = await recovery(
      m,
      p,
      s,
      Math.min(room, s.cap ?? p.budget),
      q,
      exact ?? s.filters?.query,
    );
    return say(
      noMatch(
        p.city,
        Math.min(room, s.cap ?? p.budget),
        q,
        s,
        s.swap ? f.query?.match(names)?.[1] : named,
        reason,
      ),
      { foods: s.options, phase: "alternative" },
    );
  }
  const top = s.options[0];
  check(allowed(top, p), "This choice conflicts with your profile.");
  if (
    (action.swap ||
      (turn.primary === "add" &&
        turn.source !== "hybrid" &&
        (!turn.inferred?.query || !!named) &&
        /\border\b|get me|hata|^add |kar do/.test(t))) &&
    !/show|suggest|dikhao/.test(t)
  )
    return select(result.selected ?? top, q);
  return say(suggestion(s.options, q, hi), {
    foods: s.options,
    phase: "suggest",
  });
}
