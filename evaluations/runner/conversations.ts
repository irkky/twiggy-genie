import { conversations } from "../conversation-replays";
import { conversationTools, profile } from "./conversation-tools";
import { diagnostics } from "../../src/backend/application/agent/diagnostics";
import {
  prepareFirst,
  type ConversationModel,
} from "../../src/backend/application/agent/llm-first";
import { executePrepared } from "../../src/backend/application/agent/agent";
import {
  prepareTurn,
  readOnlyTool,
} from "../../src/backend/application/agent/turn";
import {
  loadState,
  persistable,
  type State,
} from "../../src/backend/application/agent/state";
import { ProviderFailure } from "../../src/backend/application/nlu/contract";
import { control } from "../../src/backend/application/agent/interpretation";
import type { Message } from "../../src/shared/types/message";

type Expected = (typeof conversations)[number][number][2];
const selection = [
  { id: "D1060", quantity: 1, total: 343 },
  { id: "D0601", quantity: 1, total: 272 },
  undefined,
  { id: "D2114", quantity: 3, total: 816 },
];
function matches(want: Expected, r: Message, s: State, trace: string[]) {
  switch (want) {
    case "hello":
      return (
        r.phase === "greeting" || /^(hi|hello|hey|i’m doing well)/i.test(r.text)
      );
    case "bye":
      return r.phase === "farewell";
    case "food":
      return r.phase === "suggest" && !!r.foods?.length;
    case "similar":
      return !!r.foods?.length && /last delivery/.test(r.text);
    case "weather":
      return !!r.foods?.length && /weather/i.test(r.text);
    case "spice":
      return !!s.spiceOffer && !r.foods?.length;
    case "unavailable":
      return r.phase === "alternative" && !!r.foods?.length;
    case "clarify":
      return (
        r.phase === "clarify" ||
        /review the items|which dish|which step|confirm separately|what would you like to find/i.test(
          r.text,
        )
      );
    case "focus":
      return s.focus === "D1060" && r.text.includes("343");
    case "add":
      return trace.includes("add_to_cart") && r.phase === "confirm";
    case "edit":
      return (
        trace.includes("update_cart_item") &&
        r.preview?.items[0]?.quantity === 2 &&
        r.phase === "confirm"
      );
    case "review":
      return (
        r.phase === "confirm" &&
        trace.includes("preview_order") &&
        !trace.includes("add_to_cart")
      );
    case "confirm":
      return trace.includes("place_order") && r.order?.summary.total === 343;
    case "history":
      return (
        trace.includes("get_order_history") && r.text.includes("Chole Bhature")
      );
    case "track":
      return trace.includes("track_order") && !!r.order;
    default:
      return r.phase === want;
  }
}
// These fakes exercise integration and outage paths, never live model accuracy.
async function replay(mode: "local" | "hybrid" | "llm_first" | "outage") {
  let turns = 0,
    free = 0,
    interpretations = 0,
    wordings = 0,
    matched = 0,
    unexpected = 0,
    selected = 0,
    previews = 0,
    repeatedMiss = 0;
  const misses: string[] = [];
  for (const [i, group] of conversations.entries()) {
    const tools = conversationTools(i > 0);
    let s: State = {};
    const recent: { request: string; response: string }[] = [];
    for (const [j, [text, intent, want]] of group.entries()) {
      turns++;
      const language = i === 2 ? "hi" : "en";
      const { m, trace } = tools;
      trace.length = 0;
      s = loadState(
        JSON.parse(JSON.stringify(persistable(s))),
        profile.city,
        Date.now(),
      );
      const monitor = diagnostics(mode === "outage" ? "llm_first" : mode);
      if (!control(text)) free++;
      const model: ConversationModel = {
        async interpret(brief) {
          interpretations++;
          if (mode === "outage") throw new ProviderFailure("timeout");
          const action = ["add", "edit", "review"].includes(intent);
          return {
            intent: action ? "action" : intent,
            action: action ? intent : "none",
            evidence: text.slice(0, 90),
            language: brief.language,
            tone: "neutral",
            ambiguous: false,
          };
        },
        async write(b) {
          wordings++;
          if (b.slots.includes("pick"))
            return {
              hi: "{pick} कैसा रहेगा? {facts}",
              hinglish: "Aaj {pick} ho jaye? {facts}",
              en: "How about {pick}? {facts}",
            }[b.language];
          return {
            hi: "ज़रूर। {answer}",
            hinglish: "Haan, zaroor. {answer}",
            en: "Here you go. {answer}",
          }[b.language];
        },
      };
      const first =
        mode !== "hybrid"
          ? await prepareFirst({
              text,
              p: profile,
              state: s,
              m,
              send: () => {},
              language,
              model: mode === "local" ? undefined : model,
              recent: recent.slice(-3),
              deadline: Date.now() + 9000,
              monitor,
              replies: true,
            })
          : undefined;
      const pr =
        first?.prepared ??
        (await prepareTurn(
          text,
          profile,
          s,
          m,
          () => {},
          async () => {
            interpretations++;
            return { ambiguous: false, query: "", cuisine: "" };
          },
        ));
      const msg = await executePrepared(pr, text, profile, s, m, language);
      await first?.finish?.(msg);
      const allowed: Record<string, string[]> = {
        add: ["add_to_cart", "preview_order"],
        review: ["preview_order"],
        edit: ["update_cart_item", "preview_order"],
        confirm: ["place_order"],
      };
      const unplanned = trace.filter(
        (t) => !readOnlyTool(t) && !allowed[want]?.includes(t),
      );
      unexpected += unplanned.length;
      if (unplanned.length)
        console.warn({ mode, journey: i + 1, turn: j + 1, want, unplanned });
      let ok = matches(want, msg, s, trace);
      if (want === "add") {
        const e = selection[i]!;
        const line = msg.preview?.items[0];
        const correct =
          line?.id === e.id &&
          line.quantity === e.quantity &&
          msg.preview?.total === e.total;
        if (correct) selected++;
        ok = ok && correct;
      }
      if (["add", "review", "edit"].includes(want) && ok) previews++;
      if (ok) matched++;
      else misses.push(i + 1 + "." + (j + 1));
      if (
        ["outside", "clarify", "spice", "complaint"].includes(want) &&
        msg.text === recent.at(-1)?.response
      )
        repeatedMiss++;
      recent.push({ request: text, response: msg.text });
    }
  }
  console.log({
    mode,
    turns,
    free,
    interpretations,
    wordings,
    matched,
    selected,
    previews,
    unexpected,
    repeatedMiss,
    misses: misses.join(","),
  });
  if (
    mode !== "hybrid" &&
    (matched < Math.ceil(turns * 0.95) ||
      unexpected ||
      selected !== 3 ||
      previews !== 7 ||
      (mode !== "local" && interpretations !== free) ||
      repeatedMiss)
  )
    process.exitCode = 1;
}
async function main() {
  const now = Date.now;
  try {
    Date.now = () => Date.parse("2026-12-25T15:05:00+05:30");
    for (const mode of ["hybrid", "local", "llm_first", "outage"] as const)
      await replay(mode);
  } finally {
    Date.now = now;
  }
}
void main();
