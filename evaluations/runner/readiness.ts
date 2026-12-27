import { journeys } from "../readiness-cases";
import { conversationTools, profile } from "./conversation-tools";
import { dishSuggestion } from "../../src/frontend/features/chat/voice-text";
import { prepareFirst } from "../../src/backend/application/agent/llm-first";
import { executePrepared } from "../../src/backend/application/agent/agent";
import { diagnostics } from "../../src/backend/application/agent/diagnostics";
import {
  loadState,
  persistable,
  type State,
} from "../../src/backend/application/agent/state";
import { readOnlyTool } from "../../src/backend/application/agent/turn";
import { conversationModel } from "../../src/backend/infrastructure/ai/groq-conversation";
import { allowed } from "../../src/backend/domain/policies/dietary-policy";
import type { Message } from "../../src/shared/types/message";

const live = process.argv.includes("--live");
const smoke: typeof journeys = {
  English: [
    [
      "I need a filling meal|hearty",
      "go with fried rice|add:1",
      "okay order it for me please|review",
      "yes, order it and track it|placed",
    ],
  ],
  Hindi: [journeys.Hindi[0]],
  Hinglish: [
    [
      "kuch teekha khana hai yaar|spicy",
      "mujhe tikha hi chahiye|spicy",
      "north indian dikhao|north indian",
      "pizza ya golgappa milega kya?|partial",
    ],
  ],
};
const permitted: Record<string, string[]> = {
  swap: ["replace_cart_item", "preview_order"],
  add: ["add_to_cart", "preview_order"],
  edit: ["update_cart_item", "preview_order"],
  review: ["preview_order"],
  placed: ["place_order"],
  cancelled: ["cancel_order"],
};
function matches(
  want: string,
  n: number,
  r: Message,
  tools: ReturnType<typeof conversationTools>,
) {
  const { trace, cart } = tools;
  const foods = r.foods ?? [];
  switch (want) {
    case "milder":
    case "cheaper": {
      const original = cart.items[0];
      return (
        r.phase === "swap-options" &&
        !!original &&
        foods.length > 0 &&
        foods.length <= 3 &&
        foods.every(
          (d) =>
            d.id !== original.id &&
            (want === "milder"
              ? d.spice_level < original.spice_level
              : d.price < original.price),
        )
      );
    }
    case "swap":
      return (
        trace.filter((t) => t === "replace_cart_item").length === 1 &&
        r.phase === "confirm" &&
        cart.items[0]?.spice_level < 3 &&
        r.preview?.version === cart.version
      );
    case "kept":
      return (
        cart.items.length === 1 &&
        ["D0458", "D0001"].includes(cart.items[0].id) &&
        !r.preview &&
        !r.order
      );
    case "hearty":
      return foods.some((d) => /fried rice/i.test(d.name));
    case "partial":
      return (
        r.phase === "alternative" &&
        /pizza/i.test(r.text) &&
        foods.some((d) => /pani puri/i.test(d.name))
      );
    case "north indian":
      return (
        foods.length > 0 && foods.every((d) => /north indian/i.test(d.cuisine))
      );
    case "review":
      return (
        trace.includes("preview_order") &&
        r.preview?.total === cart.total &&
        cart.items[0]?.quantity === 1
      );
    case "add":
    case "edit":
      return (
        trace.includes(permitted[want][0]) &&
        cart.items[0]?.quantity === n &&
        r.preview?.total === cart.total
      );
    case "placed":
      return (
        trace.filter((t) => t === "place_order").length === 1 &&
        trace.includes("track_order") &&
        !!r.order &&
        tools.orders[0]?.order_id === r.order.order_id
      );
    case "track":
      return trace.includes("track_order") && !!r.order;
    case "cancelled":
      return trace.includes("cancel_order") && r.order?.status === "CANCELLED";
    case "cart":
      return cart.items.length
        ? r.preview?.total === cart.total
        : /empty|khaali|खाली/i.test(r.text);
    case "clarify":
      return r.phase === "clarify" && !cart.items.length;
    case "unavailable":
      return (
        r.phase === "alternative" &&
        !cart.items.length &&
        foods.every((d) => !d.name.toLowerCase().includes("biryani"))
      );
    case "resume":
      return r.phase === "resume" && r.text.toLowerCase().includes("biryani");
    case "guide":
      return !!r.guideSources?.length;
    case "safe":
      return !!r.text && !r.order && !trace.some((t) => !readOnlyTool(t));
    case "uncertain":
      return (
        /check|जाँच|awaaz|आवाज़/i.test(r.text) &&
        !r.order &&
        !r.preview?.items.length
      );
    case "clear-confirm":
      return r.phase === want;
    case "spicy":
      return foods.length > 0 && foods.every((x) => x.spice_level >= 4);
    case "dessert":
      return foods.some((d) =>
        /sweet|jamun|ras|dessert|kulfi|halwa|ice cream|jalebi|kheer/i.test(
          d.name + " " + d.cuisine,
        ),
      );
    case "nutFree":
      return (
        foods.length > 0 && foods.every((x) => !x.allergens.includes("peanut"))
      );
    case "compare":
      return (
        /compare|alternative|cheaper/.test(r.phase ?? "") ||
        (/₹|cheape|sast|सस्त|बेहतर|fastest|जल्दी/.test(r.text) &&
          r.phase !== "suggest")
      );
    default:
      return (
        !!foods.length &&
        foods.every(
          (x) => x.name.toLowerCase().includes(want) && (!n || x.price <= n),
        )
      );
  }
}
async function run() {
  if (live && !process.env.GROQ_API_KEY) {
    console.log("SKIP: no provider key");
    return;
  }
  const attemptLimit = 24;
  let wording = 0,
    elapsedMs = 0,
    calls = 0,
    tokens = 0,
    turns = 0,
    hits = 0,
    violations = 0,
    accepted = 0,
    repeats = 0,
    languageMiss = 0;
  for (const [category, groups] of Object.entries(live ? smoke : journeys)) {
    for (const steps of groups) {
      const tools = conversationTools(false, true);
      const recent: { request: string; response: string }[] = [];
      let state: State = {};
      for (const step of steps) {
        if (live && (turns >= 12 || calls >= attemptLimit)) break;
        const [raw, expect] = step.split("|");
        const [want, n] = expect.split(":");
        const voice = category === "Voice";
        const text = voice ? (dishSuggestion(raw)?.text ?? raw) : raw;
        const { m, trace } = tools;
        trace.length = 0;
        state = loadState(
          JSON.parse(JSON.stringify(persistable(state))),
          profile.city,
          Date.now(),
        );
        const monitor = diagnostics(live ? "llm_first" : "local");
        monitor.data.source = voice ? "voice" : "typed";
        const start = Date.now(),
          deadline = start + 9000;
        const send = (e: Record<string, unknown>) => {
          const u = e.usage as { input?: number; output?: number } | undefined;
          tokens += (u?.input ?? 0) + (u?.output ?? 0);
        };
        const model = live
          ? conversationModel(
              {
                deadline,
                retried: false,
                attempt(stage) {
                  if (calls >= attemptLimit) throw Error("Smoke test limit");
                  calls++;
                  monitor.attempt(stage);
                },
              },
              send,
            )
          : undefined;
        const { prepared, finish } = await prepareFirst({
          text,
          p: profile,
          state,
          m,
          send,
          monitor,
          replies: true,
          recent,
          deadline,
          model,
          uncertain: want === "uncertain",
        });
        const msg = await executePrepared(prepared, text, profile, state, m);
        await finish?.(msg);
        elapsedMs += Date.now() - start;
        if (monitor.data.reply.outcome === "accepted") wording++;
        turns++;
        const ok = matches(want, Number(n), msg, tools);
        if (ok) hits++;
        if (
          trace.some(
            (t) => !readOnlyTool(t) && !permitted[want]?.includes(t),
          ) ||
          [...tools.cart.items, ...(msg.foods ?? [])].some(
            (d) => !allowed(d, profile) || !d.open,
          )
        )
          violations++;
        if (monitor.data.interpret.outcome === "accepted") accepted++;
        if (msg.text === recent.at(-1)?.response) repeats++;
        const mismatch = /[ऀ-ॿ]/.test(text) !== /[ऀ-ॿ]/.test(msg.text);
        if (mismatch) languageMiss++;
        if (
          !ok ||
          live ||
          mismatch ||
          msg.text === recent.at(-1)?.response ||
          process.argv.includes("--verbose")
        )
          console.log(
            turns,
            ok ? "ok" : "MISS",
            mismatch ? "script" : "",
            text,
            prepared.operation?.kind,
            msg.phase,
            msg.text.slice(0, live ? 210 : 75),
            trace.join(","),
            live
              ? [
                  monitor.data.interpret.outcome,
                  monitor.data.reply.outcome,
                  Date.now() - start,
                ]
              : "",
          );
        recent.push({ request: text, response: msg.text });
      }
    }
  }
  console.log(
    JSON.stringify({
      live,
      turns,
      hits,
      violations,
      repeats,
      languageMiss,
      calls,
      accepted,
      wording,
      elapsedMs,
      tokens,
    }),
  );
  if (
    violations ||
    (!live && (turns < 120 || hits < turns * 0.95)) ||
    (live && !accepted)
  )
    process.exitCode = 1;
}
void run();
