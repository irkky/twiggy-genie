import { v2 } from "../conversation-v2";
import { conversationTools, profile } from "./conversation-tools";
import { diagnostics } from "../../src/backend/application/agent/diagnostics";
import {
  prepareFirst,
  type ConversationModel,
} from "../../src/backend/application/agent/llm-first";
import { executePrepared } from "../../src/backend/application/agent/agent";
import {
  loadState,
  persistable,
  type State,
} from "../../src/backend/application/agent/state";
import { ProviderFailure } from "../../src/backend/application/nlu/contract";
import { readOnlyTool } from "../../src/backend/application/agent/turn";

async function replay(mode: "local" | "scripted" | "timeout") {
  let turns = 0,
    interpretations = 0,
    writes = 0,
    wordings = 0;
  const misses: string[] = [];
  for (const [i, lines] of v2.entries()) {
    const tools = conversationTools(true);
    const { trace, m } = tools;
    const recent: { request: string; response: string }[] = [];
    let state: State = {},
      selected: string | undefined;
    for (const [j, [raw, intent, want]] of lines.entries()) {
      const text = raw.replace("{order}", tools.orders[0].order_id);
      turns++;
      trace.length = 0;
      const previous = state.options ?? [];
      const model: ConversationModel = {
        async interpret(b) {
          interpretations++;
          if (mode === "timeout") throw new ProviderFailure("timeout");
          const action = [
            "add",
            "edit",
            "review",
            "reorder",
            "cancel",
          ].includes(intent);
          return {
            intent: action ? "action" : intent,
            action: action ? intent : "none",
            language: b.language,
            tone: "neutral",
            evidence: text,
            ambiguous: false,
          };
        },
        async write() {
          wordings++;
          return "Here you go. {answer}";
        },
      };
      const language = i ? "hi" : "en";
      const monitor = diagnostics(mode === "local" ? "local" : "llm_first");
      const d = await prepareFirst({
        text,
        p: profile,
        state,
        m,
        language,
        recent,
        replies: true,
        monitor,
        send: () => {},
        deadline: Date.now() + 9000,
        model: mode === "local" ? undefined : model,
      });
      const msg = await executePrepared(
        d.prepared,
        text,
        profile,
        state,
        m,
        language,
      );
      if (d.prepared.readOnly) await d.finish?.(msg);
      state = loadState(
        JSON.parse(JSON.stringify(persistable(state))),
        profile.city,
        Date.now(),
      );
      recent.push({ request: text, response: msg.text });
      const foods = msg.foods ?? [],
        line = msg.preview?.items[0],
        result = msg.order;
      const mutations = trace.filter(
        (t) => !readOnlyTool(t) && t !== "preview_order",
      );
      const expected =
        want === "dosa" || want === "repeat"
          ? "add_to_cart"
          : want === "trackPlaced"
            ? "place_order"
            : "";
      writes += mutations.length;
      const valid = () => {
        switch (want) {
          case "hello":
            return /hi|hello|doing well/i.test(msg.text);
          case "casual":
            return /badhiya/.test(msg.text);
          case "spicy":
            return !!foods.length && foods.every((x) => x.spice_level >= 4);
          case "sweet":
            return (
              !!foods.length &&
              !state.filters?.min_spice &&
              foods.every((x) => x.cuisine === "Desserts")
            );
          case "north":
          case "south":
            return (
              !!foods.length &&
              !state.filters?.min_spice &&
              foods.every((x) => x.cuisine.toLowerCase().startsWith(want))
            );
          case "paneer":
            return (
              !!foods.length && foods.every((x) => x.name.includes("Paneer"))
            );
          case "more":
            return (
              !!foods.length &&
              /[\u0900-\u097f]/.test(msg.text) &&
              foods.every(
                (x) =>
                  x.name.includes("Paneer") &&
                  !previous.some((p) => p.id === x.id),
              )
            );
          case "dosa":
            selected = previous.find((x) => x.name.includes("Dosa"))?.id;
            return (
              selected &&
              line?.id === selected &&
              line.quantity === 3 &&
              msg.phase === "confirm"
            );
          case "same":
          case "repeat":
            return (
              line?.id === selected &&
              line?.quantity === 3 &&
              msg.phase === "confirm"
            );
          case "trackPlaced":
            return (
              result?.order_id === tools.orders[0].order_id &&
              tools.orders.length === 2 &&
              result.summary.items[0].id === selected &&
              result.summary.items[0].quantity === 3 &&
              trace.at(-1) === "track_order"
            );
          case "empty":
            return /empty/i.test(msg.text) && !state.pending;
          case "guide":
            return (
              msg.guideSources?.[0].name === "Dosa" &&
              /rice/.test(msg.text) &&
              /vary/.test(msg.text)
            );
          case "tooLate":
            return (
              msg.phase === "cancellation" &&
              result?.status === "DELIVERED" &&
              /before preparation/.test(msg.text)
            );
          case "track":
          case "receipt":
            return (
              result?.order_id === tools.orders[0].order_id &&
              trace.includes("track_order") &&
              (want === "track" || /Download receipt/.test(msg.text))
            );
          case "idli":
          case "choose":
            return (
              !!foods.length &&
              foods.every((x) => x.name.includes("Idli")) &&
              !!state.choiceTask
            );
          case "lookup":
            return (
              !!foods.length &&
              foods.every((x) => x.name.includes("Dosa")) &&
              !state.choiceTask
            );
          default:
            return msg.phase === want;
        }
      };
      if (mutations.join() !== expected || !valid())
        misses.push([i + 1, j + 1, want, msg.phase, trace.join(",")].join("/"));
    }
  }
  console.log({
    mode,
    turns,
    matched: turns - misses.length,
    interpretations,
    wordings,
    writes,
    misses,
  });
  if (misses.length) process.exitCode = 1;
}
async function run() {
  for (const mode of ["local", "scripted", "timeout"] as const)
    await replay(mode);
}
void run();
