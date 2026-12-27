import { discovery, dishTargets } from "./discovery";
import { resolveControl } from "./cart-controls";
import { approval } from "../nlu/checkout";
import { parseTurn } from "../nlu/parse";
import type { Profile } from "../../../shared/types/profile";
import type { Cart } from "../../../shared/types/cart";
import type { Message } from "../../../shared/types/message";
import { ProviderFailure, type Send, type Interpreter } from "../nlu/contract";
import { groundedProposal, type Proposal } from "../nlu/proposal";
import { prepareTurn, type Prepared } from "./turn";
import { messageLanguage, type Language } from "./wording";
import {
  type ReplyBrief,
  renderReply,
  replySlots,
  localize,
  orderAnswer,
  repair,
} from "./conversational-replies";
import type { MCP, State } from "./agent-types";
import type { Monitor } from "./diagnostics";
import { orderEvidence } from "../nlu/selection";
import { control, decide } from "./interpretation";
import { fits } from "./preferences";
import { freshness } from "./state";
import { isMemory } from "../nlu/personal";
import { injection } from "../nlu/parse";
import { replacementRequest } from "./replacement-request";

type Exchange = { request: string; response: string };
export type ConversationModel = {
  interpret: (brief: ReturnType<typeof context>) => Promise<unknown>;
  write: (
    brief: ReplyBrief,
  ) => Promise<
    string | { draft: string; alternative: string; reason?: string }
  >;
};
function redact(value: string) {
  if (
    /\b(?:address|street(?! food)|road|apartment|flat|password|secret|api[_ -]?key|token|otp|card number|cvv)\b|पता|पासवर्ड/i.test(
      value,
    )
  )
    return "[private]";
  return value.replace(
    /\b[\w.+-]+@[\w.-]+|https?:\/\/\S+|\b[\da-f-]{32,}\b|(?:\+?\d[ -]?){8,}/gi,
    "[private]",
  );
}
function context(
  request: string,
  s: State,
  p: Profile,
  c: Cart,
  language: Language,
  replies: boolean,
  recent: Exchange[],
) {
  return {
    request: redact(request),
    language,
    replies,
    city: p.city,
    goal: s.tracking?.goal,
    pending: !!s.pending,
    recentOrder: !!s.orderRef && s.orderRef.until > Date.now(),
    lastSearch: {
      dishes: s.searchTerms?.map(redact),
      query: s.filters?.query && redact(s.filters.query),
      cuisine: s.filters?.cuisine,
      unavailable: s.alternativeFor && redact(s.alternativeFor),
    },

    waitingFor: s.choiceTask ? "choice to add" : s.awaiting?.kind,
    choices: s.options?.slice(0, 6).map(({ name, restaurant, id }, i) => ({
      position: i + 1,
      name,
      restaurant,
      focused: id === s.focus || undefined,
      recommended: id === s.suggestedId || undefined,
    })),
    quantity: s.choiceTask?.quantity ?? s.qty,
    cart: c.items.slice(0, 6).map(({ name, quantity, restaurant, mine }) => ({
      name,
      quantity,
      restaurant,
      mine,
    })),
    total: c.total,
    limits: {
      budget: p.budget,
      cap: s.cap,
      perItem: s.unitCap,
      diet: p.diet,
      exclude: p.allergens,
      filters: s.filters && {
        diet: s.filters.diet,
        maxMinutes: s.filters.max_eta,
        exclude: s.filters.exclude_allergens,
        minSpice: s.filters.min_spice,
        maxSpice: s.filters.max_spice,
      },
      omit: s.omitted,
    },
    recent: recent.slice(-4).map((x) => ({
      user: redact(x.request).slice(0, 100),
      assistant: redact(x.response).slice(0, 96),
    })),
  };
}
const failure = (error: unknown) =>
  error instanceof ProviderFailure ? error.code : "provider unavailable";

type Input = {
  text: string;
  p: Profile;
  state: State;
  m: MCP;
  send: Send;
  language?: "en" | "hi";
  replies: boolean;
  uncertain?: boolean;
  monitor: Monitor;
  model?: ConversationModel;
  recent?: Exchange[];
  deadline: number;
};
export async function prepareFirst(input: Input) {
  const { text, p, state, m, send, model, monitor, replies, deadline } = input;
  const lang =
    state.lastLanguage &&
    /^(?:ok(?:ay)?|yes|no|yeah|sure|more|[0-9]+)[.! ]*$/i.test(text.trim())
      ? state.lastLanguage
      : messageLanguage(text, input.language);
  const { interpret, reply } = monitor.data;
  // A comparative edit is a cart instruction, even if a model would rank dishes.
  const request = !input.uncertain && replacementRequest(text, state);
  if (request) {
    interpret.outcome = "control";
    monitor.data.resolution = "control";
    monitor.data.reference = "cart";
    const prepared = await prepareTurn(
      text,
      p,
      state,
      m,
      send,
      undefined,
      Date.now(),
      { kind: "replace", request },
    );
    prepared.language = lang;
    return { prepared };
  }
  const controlRoute = await resolveControl(
    text,
    state,
    m,
    lang,
    input.uncertain,
  );
  if (controlRoute) {
    interpret.outcome = "control";
    monitor.data.resolution = "control";
    delete state.spiceOffer;
    const { operation, snapshot, reply, phase, pending } = controlRoute;
    if (operation?.kind === "cancel") monitor.data.reference = "order";
    else if (
      operation?.kind === "remove" ||
      operation?.kind === "clear" ||
      operation?.kind === "edit"
    )
      monitor.data.reference = "cart";
    const prepared = await prepareTurn(
      text,
      p,
      state,
      m,
      send,
      undefined,
      Date.now(),
      operation ?? { kind: "cart" },
      snapshot,
    );
    prepared.language = lang;
    if (reply) {
      prepared.plan.reply = {
        role: "assistant",
        phase: phase ?? "clarify",
        text: reply,
        preview: phase === "clear-confirm" ? snapshot : undefined,
      };
      prepared.plan.draft.removal = pending;
      prepared.localized = true;
      prepared.readOnly = true;
    }
    return { prepared };
  }
  const offer = state.spiceOffer;
  delete state.spiceOffer;
  if (
    offer &&
    !state.pending &&
    !state.approval &&
    offer.until > Date.now() &&
    offer.revision === state.tracking?.revision &&
    /^(?:yes|yes please|sure|ok|okay|haan|हाँ|हां|show them|remove (?:the )?spice filter)[.! ।]*$/i.test(
      text.trim(),
    )
  ) {
    interpret.outcome = "control";
    monitor.data.resolution = "control";
    const approved = structuredClone(state);
    if (approved.filters) {
      delete approved.filters.min_spice;
      delete approved.filters.max_spice;
    }
    if (approved.tracking)
      approved.tracking.slots = approved.tracking.slots.filter(
        (s) => s.kind !== "spice",
      );
    const prepared = await prepareTurn(
      "show " + (offer.quantity > 1 ? offer.quantity + " " : "") + offer.query,
      p,
      approved,
      m,
      send,
    );
    prepared.readOnly = true;
    return { prepared };
  }
  const consent = approval(text);
  if (
    consent &&
    state.pending &&
    state.approval &&
    state.approval.until > Date.now() &&
    state.approval.revision === state.tracking?.revision
  ) {
    interpret.outcome = "control";
    monitor.data.resolution = "control";
    const prepared = await prepareTurn(
      text,
      p,
      state,
      m,
      send,
      undefined,
      Date.now(),
      { kind: "confirm", track: consent.track },
    );
    prepared.language = lang;
    return { prepared };
  }
  if (control(text)) {
    interpret.outcome = "control";
    monitor.data.resolution = "control";
    const prepared = await prepareTurn(text, p, state, m, send);
    if (
      consent &&
      !state.pending &&
      /\b(?:yes|yeah|yep)\b.*\border\b/i.test(text)
    ) {
      prepared.plan.reply = {
        role: "assistant",
        phase: "clarify",
        text: localize(lang)(
          "There’s no active preview. Say “checkout” to review your cart first.",
          "पहले चेकआउट पर कार्ट की समीक्षा करें।",
          "Pehle checkout se cart review karo.",
        ),
      };
      prepared.readOnly = true;
      prepared.localized = true;
    }
    prepared.language = lang;
    return { prepared };
  }
  const snapshot = (await m.call("view_cart")).cart;
  // Reuse the same versioned snapshot throughout preparation, never across a write.
  const reads = {
    call: (name, args) =>
      name === "view_cart"
        ? Promise.resolve({ cart: snapshot })
        : m.call(name, args),
  } as MCP;
  let hint: Proposal | undefined;
  if (model && redact(text) !== "[private]") {
    try {
      const brief = context(
        text,
        state,
        p,
        snapshot,
        lang,
        replies,
        input.recent ?? [],
      );
      const output = await monitor.time("interpret", () =>
        model.interpret(brief),
      );
      const result = groundedProposal(output, brief.request);
      hint = result.hint;
      monitor.data.proposal = interpret.outcome =
        result.reason ?? (hint?.ambiguous ? "ambiguous" : "accepted");
    } catch (e) {
      interpret.outcome = failure(e);
    }
  } else
    interpret.outcome = model
      ? "skipped"
      : monitor.data.routing === "local"
        ? "disabled"
        : "no key";
  const raw = parseTurn(text);
  const search = discovery(raw, state, hint);
  const route: ReturnType<typeof decide> = search
    ? {
        operation: search,
        readOnly: true,
        freshCategory: !search.keep && !!search.cuisine,
      }
    : decide(text, state, snapshot, lang, hint);
  monitor.data.reference = route.conflict
    ? "conflict"
    : route.awaitListing
      ? "pending"
      : route.operation?.kind === "add"
        ? route.operation.earlier
          ? "earlier"
          : state.choiceTask
            ? "choice"
            : state.suggestedId === route.operation.id
              ? "recommendation"
              : "listing"
        : route.operation?.kind === "edit"
          ? "cart"
          : undefined;
  if (route.conflict)
    interpret.outcome = hint?.ambiguous ? "ambiguous" : "ungrounded";
  // Existing retrieval validation checks keyword spans and craving evidence.
  // Reusing the interpretation here requires no further model request.
  const semantic: Interpreter | undefined =
    hint &&
    !hint.ambiguous &&
    ["search", "recommend", "compare"].includes(hint.intent)
      ? async () => ({
          query: dishTargets(raw, hint)[0] ?? "",
          cuisine: raw.entities.cuisine ?? "",
          ambiguous: false,
          craving: hint?.craving,
          evidence: hint?.evidence,
          comparison: hint?.comparison,
        })
      : undefined;
  const category =
    /\b(?:sweets?|desserts?|mithai|breakfast|dinner|lunch|snacks?|meetha|south indian|north indian|chinese|street food)\b|मिठाई|मीठा|नाश्ता/i.test(
      text,
    );
  const switchTopic =
    route.freshCategory ||
    (!!search &&
      !search.keep &&
      hint?.relation === "switch" &&
      !search.spice) ||
    (!route.operation &&
      !route.reply &&
      !raw.limits.spicy &&
      !raw.limits.mild &&
      !raw.limits.exclude.length &&
      (category ||
        !!raw.entities.cuisine ||
        (!!raw.entities.dish &&
          (hint?.relation === "switch" ||
            /\b(?:instead|switch|rather|now)\b/i.test(text)))));
  const base = structuredClone(state);
  if (
    base.filters?.query &&
    /^(?:tikha|teekha|spicy|mild)$/i.test(base.filters.query)
  )
    delete base.filters.query;
  if (switchTopic && base.casualSpice && base.filters) {
    delete base.filters.min_spice;
    delete base.filters.max_spice;
    delete base.casualSpice;
    if (base.tracking)
      base.tracking.slots = base.tracking.slots.filter(
        (x) => x.kind !== "spice",
      );
  }
  const prepared = await prepareTurn(
    route.query ?? text,
    p,
    base,
    reads,
    send,
    semantic,
    Date.now(),
    route.operation,
    snapshot,
  );
  const { plan, turn } = prepared;
  plan.quantityChoice = route.quantityChoice;
  prepared.snapshot = snapshot;
  prepared.language = lang;
  if (raw.limits.spicy || raw.limits.mild || search?.spice)
    plan.draft.casualSpice =
      !/\b(?:(?:only|always|strictly|must be|no|never|avoid|sirf|hamesha) (?:spicy|mild|tikha|teekha)|(?:spicy|mild|tikha|teekha) only)\b|(?:सिर्फ|हमेशा|बिना) तीख|तीखा नहीं/i.test(
        text,
      );
  if (plan.operation === "suspend" && state.filters) {
    plan.draft.cap ??= state.cap;
    plan.draft.unitCap ??= state.unitCap;
    plan.draft.filters = {
      ...plan.draft.filters,
      max_eta: state.filters.max_eta,
      ...(base.casualSpice === false
        ? {
            min_spice: base.filters?.min_spice,
            max_spice: base.filters?.max_spice,
          }
        : {}),
    };
  }
  // A budget-only follow-up has no new dish span for the keyword parser.
  // Keep a verified interpretation distinct from the local filter resolution.
  const refinement =
    hint?.action === "none" &&
    !hint.ambiguous &&
    (hint.intent === "search" || hint.intent === "recommend") &&
    !raw.entities.dish &&
    !raw.entities.cuisine &&
    !raw.issues.length &&
    (raw.limits.amount != null ||
      raw.limits.minutes != null ||
      !!raw.limits.diet ||
      !!raw.limits.exclude.length);
  if (
    (turn.provider === "ungrounded" && !refinement) ||
    turn.provider === "invalid"
  )
    interpret.outcome = turn.provider;
  if (hint && hint.intent === "action" && route.readOnly && !route.reply)
    interpret.outcome = "guarded";
  if (route.reply) {
    let answer = route.reply;
    const consecutive =
      input.recent?.filter(
        (x) => x.request.toLowerCase() === text.toLowerCase(),
      ).length ?? 0;
    if (route.topic === "outside" && consecutive) {
      const tr = localize(lang);
      answer =
        consecutive === 1
          ? tr(
              "That’s outside my food and delivery information. I can check your latest order, if you like.",
              "मेरे पास सिर्फ़ खाने और डिलीवरी की जानकारी है। पिछला ऑर्डर देखना चाहेंगे?",
              "Main food aur delivery ki info de sakta hoon. Last order dekhna hai?",
            )
          : tr(
              "I don’t have a reliable source for that. Try a current news source.",
              "मेरे पास इसकी भरोसेमंद जानकारी नहीं है। ताज़ा समाचार देखें।",
              "Mere paas iski verified info nahi hai. Latest news check karein.",
            );
    }
    if (route.topic === "complaint" && snapshot.items.length) {
      answer =
        localize(lang)(
          "Sorry for the confusion. Your cart currently has ",
          "माफ़ कीजिए। अभी आपके कार्ट में है ",
          "Sorry, abhi cart mein hai ",
        ) +
        snapshot.items.map((x) => x.quantity + " × " + x.name).join(", ") +
        " · ₹" +
        snapshot.total +
        ". " +
        localize(lang)(
          "Say “checkout” to review it.",
          "समीक्षा के लिए “checkout” कहें।",
          "Review ke liye “checkout” bolo.",
        );
    }
    if (
      replies &&
      hint?.reply &&
      route.topic === hint.intent &&
      ["greeting", "farewell"].includes(hint.intent)
    ) {
      const mismatch =
        route.topic === "greeting" &&
        /^(hi|hey|hello|namaste)[!. ]*$/i.test(text.trim()) &&
        /doing well|fine|badhiya|बढ़िया/i.test(hint.reply);
      const valid =
        mismatch || input.recent?.at(-1)?.response === hint.reply
          ? undefined
          : renderReply(hint.reply, lang);
      if (valid) answer = valid;
      reply.outcome = valid ? "accepted" : "invalid";
    }
    plan.draft = structuredClone(prepared.previous);
    plan.operation = route.topic ? "update" : "clarify";
    plan.goal = state.tracking?.goal;
    if (route.topic === "complaint") plan.draft.choiceTask = undefined;
    if (route.foods?.length) {
      plan.draft.options = route.foods;
      plan.draft.focus =
        route.foods.length === 1 ? route.foods[0].id : undefined;
      plan.operation = "update";
    }
    plan.reply = {
      role: "assistant",
      text: answer,
      phase: route.topic ?? "clarify",
      foods: route.foods,
      guideSources: route.guideSources,
      mode: "Local",
    };
    prepared.localized = true;
  }
  if (route.awaitListing && route.foods?.length && state.display) {
    const quantity = route.qty ?? state.qty ?? 1;
    plan.draft.qty = quantity;
    if (plan.reply && quantity > 1)
      plan.reply.text = localize(lang)(
        "Which restaurant for " + quantity + " portions?",
        "किस रेस्टोरेंट से " + quantity + " प्लेट चाहिए?",
        quantity + " plates kis restaurant se chahiye?",
      );
  }
  // Bind the request to the version actually seen before searching. Only the
  // transition can bind it to displayed results, once tools have completed.
  if (
    route.awaitListing ||
    (!route.reply &&
      !route.operation &&
      turn.primary === "add" &&
      !turn.fuzzy &&
      orderEvidence(text)?.explicit)
  )
    plan.choiceVersion = snapshot.version;
  if (route.qty) plan.draft.qty = route.qty;
  if (route.topic || route.reply) prepared.personal = undefined;
  // Proposals never elevate a read to a write, even on an interpreter mismatch.
  const writes = turn.objectives.some(
    (o) => o.execution === "write" || o.execution === "confirmation",
  );
  prepared.readOnly = !!(
    plan.reply ||
    route.readOnly ||
    turn.source === "hybrid" ||
    (!writes &&
      !turn.action.edit &&
      !state.swap &&
      !state.edit &&
      turn.primary !== "affirm")
  );
  if (hint && writes && !plan.reply && !route.operation) {
    const action = hint.action;
    const compatible = turn.objectives.some(
      (o) =>
        o.id === action ||
        (o.id === "select" && action === "add") ||
        (o.id === "add" && action === "edit") ||
        (o.id === "edit" && action === "add") ||
        (o.id === "repeat" && action === "reorder"),
    );
    if (hint.intent !== "action" || hint.ambiguous || !compatible) {
      prepared.readOnly = true;
      plan.draft = structuredClone(prepared.previous);
      plan.operation = "clarify";
      plan.reply = {
        role: "assistant",
        phase: "clarify",
        text: localize(lang)(
          "I haven’t changed your cart. Which item and quantity did you mean?",
          "कार्ट नहीं बदला। कौन सी डिश और कितनी प्लेट चाहिए?",
          "Cart nahi badla. Kaunsi dish aur kitni plates chahiye?",
        ),
      };
      prepared.localized = true;
      interpret.outcome = hint.ambiguous ? "ambiguous" : "guarded";
    }
  }
  monitor.data.resolution =
    route.conflict || interpret.outcome === "guarded"
      ? "guarded"
      : hint &&
          !hint.ambiguous &&
          interpret.outcome === "accepted" &&
          (search ||
            route.topic === hint.intent ||
            route.operation?.kind === hint.intent ||
            turn.provider === "accepted" ||
            (hint.intent === "action" && route.operation?.kind === hint.action))
        ? "semantic"
        : "local";
  if (!replies) reply.outcome = "disabled";
  const finish = async (msg: Message) => {
    if (
      msg.phase === "alternative" &&
      route.freshCategory &&
      snapshot.items.length &&
      snapshot.total >= (state.cap ?? p.budget)
    ) {
      msg.text = localize(lang)(
        "Your cart already totals ₹" +
          snapshot.total +
          ". There’s no remaining search budget. Would you like to change the cart first?",
        "कार्ट का कुल ₹" +
          snapshot.total +
          " है। खोज के बजट में जगह नहीं बची। पहले कार्ट बदलें?",
        "Cart ka total ₹" +
          snapshot.total +
          " hai. Search budget nahi bacha. Pehle cart badlein?",
      );
      return;
    }
    const repeat = msg.text === input.recent?.at(-1)?.response;
    if (
      repeat &&
      msg.preview &&
      msg.phase === "confirm" &&
      route.operation?.kind === "review"
    ) {
      msg.text =
        localize(lang)(
          "Your cart is unchanged. ",
          "कार्ट में कोई बदलाव नहीं हुआ। ",
          "Cart mein koi badlav nahi hua. ",
        ) + msg.text;
    }
    if (msg.phase === "suggest" && msg.foods?.length && repeat) {
      const excluded = turn.limits.exclude;
      if (
        excluded.length &&
        msg.foods.every((d) => !excluded.some((x) => d.allergens.includes(x)))
      ) {
        const labels = excluded.join(", ").replaceAll("_", " ");
        msg.text =
          localize(lang)(
            "The catalogue doesn’t list " +
              labels +
              ". I can’t verify kitchen cross-contact.",
            "इनकी सूची में " + labels + " नहीं है। रसोई में संपर्क की पुष्टि नहीं हो सकती।",
            "Inki list mein " +
              labels +
              " nahi hai. Kitchen mein cross-contact ka pata nahi hai.",
          ) +
          " " +
          msg.text;
      } else if (
        turn.limits.amount != null &&
        state.cap &&
        msg.foods.every(
          (d) => d.price * (state.qty ?? 1) + snapshot.total <= state.cap!,
        )
      ) {
        const cap = "₹" + state.cap;
        msg.text =
          localize(lang)(
            "Still within " + cap + ". ",
            cap + " के बजट में यही पसंद है। ",
            cap + " ke budget mein bhi ye fit hai. ",
          ) + msg.text;
      }
      if (
        msg.text === input.recent?.at(-1)?.response &&
        (state.filters?.min_spice || state.filters?.max_spice)
      ) {
        const d = msg.foods[0];
        msg.text =
          d.name +
          " · " +
          localize(lang)("spice level", "तीखापन", "spice level") +
          " " +
          d.spice_level +
          "/5 · ₹" +
          d.price * (state.qty ?? 1) +
          " · " +
          d.eta +
          localize(lang)(
            " min. Want to compare the options?",
            " मिनट। विकल्पों की तुलना करें?",
            " min. Options compare karein?",
          );
      }
    }
    if (
      msg.phase === "alternative" &&
      prepared.readOnly &&
      !state.searchTerms &&
      !(search && msg.foods?.length)
    )
      await offerSpiceChange(input, prepared, msg, snapshot, lang);
    if (
      ["complaint", "clarify", "alternative"].includes(msg.phase ?? "") &&
      msg.text === input.recent?.at(-1)?.response
    ) {
      msg.text = repair(lang, msg, snapshot, state);
      return;
    }
    if (state.spiceOffer) return;
    if (
      msg.phase !== "receipt" &&
      msg.order &&
      ["track", "history"].includes(turn.primary)
    )
      orderAnswer(msg, lang, turn.primary === "history");

    if (
      !model ||
      !replies ||
      prepared.localized ||
      msg.order ||
      msg.preview ||
      turn.validation !== "valid" ||
      interpret.outcome !== "accepted" ||
      !prepared.readOnly ||
      injection.test(text) ||
      (prepared.personal && isMemory(prepared.personal.kind))
    )
      return;
    const explain =
      ["compare", "details"].includes(turn.primary) ||
      hint?.followUp === "compare" ||
      hint?.followUp === "details";
    if (
      !["suggest", "alternative", "compare"].includes(msg.phase ?? "") &&
      !explain
    )
      return;
    if (msg.phase === "blocked" || msg.phase === "clarify" || state.spiceOffer)
      return;
    if (deadline - Date.now() < 750) {
      reply.outcome = "deadline";
      return;
    }
    await composeReply(
      msg,
      prepared,
      state,
      lang,
      model,
      monitor,
      hint?.tone ?? "neutral",
      redact(text).slice(0, 180),
      input.recent?.at(-1)?.response,
    );
  };
  return { prepared, finish };
}

async function composeReply(
  msg: Message,
  pr: Prepared,
  s: State,
  language: Language,
  model: ConversationModel,
  monitor: Monitor,
  tone: Proposal["tone"],
  request: string,
  previous?: string,
) {
  const slots = replySlots(
    msg,
    s,
    language,
    !!(pr.personal && !pr.personal.craving) ||
      !!pr.turn.limits.exclude.length ||
      !!msg.guideSources?.length,
  );
  const pick = msg.foods?.[0];
  const second = msg.foods?.[1];
  const tr = localize(language);
  const reasons: Record<string, string> = {};
  if (pick && slots.pick) {
    if (second && pick.price < second.price) {
      const diff = "₹" + (second.price - pick.price) * (s.qty ?? 1);
      reasons.price = tr(
        "That’s " + diff + " less than " + second.name + ".",
        second.name + " से " + diff + " सस्ता है।",
        second.name + " se " + diff + " sasta hai.",
      );
    }
    if (second && pick.eta < second.eta) {
      const delta = second.eta - pick.eta;
      reasons.time = tr(
        "It’s about " + delta + " minutes quicker than " + second.name + ".",
        second.name + " से करीब " + delta + " मिनट जल्दी।",
        second.name + " se kareeb " + delta + " minute jaldi.",
      );
    }
    if (s.filters?.min_spice || s.filters?.max_spice)
      reasons.spice =
        tr("Spice level", "तीखापन", "Spice level") +
        " " +
        pick.spice_level +
        "/5.";
  }
  const brief: ReplyBrief = {
    language,
    tone,
    goal: msg.phase ?? pr.turn.primary,
    request,
    slots: Object.keys(slots),
    reasons: Object.keys(reasons),
    constraints: {
      spice: s.filters?.min_spice ?? s.filters?.max_spice,
      maxMinutes: s.filters?.max_eta,
      budget: s.cap,
    },

    followUp: !!pr.previous.options?.length,
    preference: pr.personal?.craving ?? pr.personal?.kind,
    candidates: (
      msg.foods ??
      (msg.phase === "alternative" ? [] : s.options) ??
      []
    )
      .slice(0, 3)
      .map(({ name, restaurant, price, rating, eta, spice_level }) => ({
        name,
        spice_level,
        restaurant,
        price,
        rating,
        eta,
      })),
  };
  try {
    const value = await monitor.time("reply", () => model.write(brief));
    if (
      typeof value !== "string" &&
      value.reason &&
      Object.hasOwn(reasons, value.reason) &&
      slots.facts
    )
      slots.facts += " " + reasons[value.reason];
    const custom = renderReply(
      typeof value === "string" ? value : value.draft,
      language,
      slots,
    );
    const rendered =
      custom ??
      (typeof value === "string"
        ? undefined
        : renderReply(value.alternative, language, slots));
    if (rendered === previous && rendered) {
      monitor.data.reply.outcome = "unused";
      return;
    }
    if (rendered) msg.text = rendered;
    monitor.data.reply.outcome = rendered ? "accepted" : "invalid";
    if (rendered && !custom) monitor.data.reply.constrained = true;
  } catch (e) {
    monitor.data.reply.outcome = failure(e);
  }
}

// A second lookup diagnoses only a prior spice preference. Keep every other
// restriction and ask permission before changing either the filters or choices.
async function offerSpiceChange(
  input: Input,
  pr: Prepared,
  msg: Message,
  cart: Cart,
  lang: Language,
) {
  const { state: s, p, m } = input;
  const { turn, previous } = pr;
  const query = turn.retrieval?.keyword ?? turn.entities.dish;
  const f = s.filters;
  if (
    !query ||
    !f ||
    !s.tracking ||
    !previous.filters ||
    turn.limits.spicy ||
    turn.limits.mild ||
    !(f.min_spice || f.max_spice) ||
    turn.restaurant ||
    pr.personal?.more
  )
    return false;
  const quantity = s.qty ?? 1;
  const max_price = Math.min(
    s.unitCap ?? Infinity,
    Math.floor(((s.cap ?? p.budget) - cart.total) / quantity),
  );
  if (max_price <= 0) return false;
  const filters = {
    ...f,
    query,
    min_spice: undefined,
    max_spice: undefined,
    max_price,
    restaurant_id: cart.items[0]?.restaurant_id ?? f.restaurant_id,
  };
  const pool = (
    await m.call("get_recommendations", { ...filters, limit: 120 })
  ).dishes.filter(
    (d) =>
      d.open &&
      d.price <= max_price &&
      d.name.toLowerCase().includes(query.toLowerCase()) &&
      fits(d, { ...s, filters }, p),
  );
  const candidate = pool.sort((a, b) => a.price - b.price)[0];
  if (!candidate || pool.some((d) => fits(d, s, p))) return false;
  s.spiceOffer = {
    query,
    quantity,
    revision: s.tracking.revision,
    until: Date.now() + freshness,
  };
  s.options = undefined;
  s.focus = undefined;
  s.display = undefined;
  s.browse = undefined;
  msg.foods = undefined;
  const label =
    quantity +
    " × " +
    candidate.name +
    " · ₹" +
    candidate.price * quantity +
    " · " +
    candidate.spice_level +
    "/5";
  msg.text =
    label +
    ". " +
    localize(lang)(
      "This doesn’t match your earlier spice preference. Should I remove just that filter and show matches?",
      "यह आपकी पिछली तीखेपन की पसंद से अलग है। सिर्फ़ तीखेपन की शर्त हटाकर विकल्प दिखाऊँ?",
      "Pehle wali spice preference match nahi hui. Sirf spice filter hata ke options dikhaun?",
    );
  return true;
}
