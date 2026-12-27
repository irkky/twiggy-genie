import { it, expect, vi } from "vitest";
import {
  conversationTools,
  profile,
} from "../../evaluations/runner/conversation-tools";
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
import { readOnlyTool } from "../../src/backend/application/agent/turn";
import { ProviderFailure } from "../../src/backend/application/nlu/contract";
import type { Proposal } from "../../src/backend/application/nlu/proposal";
import type { Message } from "../../src/shared/types/message";

type Hint = Partial<Proposal>;
const filling: Hint = { intent: "recommend", craving: "hearty" };
const spicy: Hint = { spice: "spicy" };
const rice: Hint = { intent: "action", action: "add", target: "fried rice" };
const pav: Hint = { ...rice, target: "pav bhaji" };
const dish = (...dishes: string[]): Hint => ({ dishes });
const north: Hint = { cuisine: "North Indian", relation: "switch" };
const toolsFor: Record<string, string[]> = {
  add: ["add_to_cart", "preview_order"],
  review: ["preview_order"],
  placed: ["place_order"],
  cancelled: ["cancel_order"],
};
type Step = [string, string, Hint?];
const paths: Record<string, Step[]> = {
  "hunger to checkout": [
    ["I need a meal that will fill me up", "filling", filling],
    ["go with fried rice", "add", rice],
    ["okay order it for me please", "review", rice],
    ["yes, order it and track it", "placed"],
    ["cancel kar di", "unclear"],
    ["cancel it", "cancelled"],
  ],
  "keep a prior filter": [
    ["kuch tikha khaana hai", "hot", { target: "tikha" }],
    ["don't remove, show me dishes in that", "hot", { spice: "keep" }],
    ["North Indian dikhao", "north", north],
    ["what's in my bag?", "empty", { intent: "cart" }],
  ],
  "missing and regional terms": [
    ["pizza or golgappa?", "partial", dish("pizza", "golgappa")],
    ["roti ya chapati milegi?", "bread", dish("roti", "chapati")],
    ["what about roti?", "bread", dish("roti")],
    ["check for north india", "north", north],
  ],
  "two targets and budget": [
    [
      "idli or dosa for breakfast",
      "pair",
      { ...dish("idli", "dosa"), occasion: "breakfast" },
    ],
    ["keep it under 300", "bounded"],
    ["show my cart", "empty"],
    ["show me dosa please", "dosa", dish("dosa")],
  ],
  "short Hindi refinements": [
    ["मुझे डोसा दिखाओ", "dosa", dish("डोसा")],
    ["300 के अंदर", "dosa"],
    [
      "सबसे सस्ता कौन सा है?",
      "comparison",
      { intent: "compare", comparison: "cheapest" },
    ],
    ["मेरा कार्ट दिखाओ", "empty"],
  ],
  "English questions and topic changes": [
    ["Hello!", "hello", { intent: "greeting", reply: "I'm doing well!" }],
    ["How are you?", "well", { intent: "greeting" }],
    ["Is there pizza?", "pizza", dish("pizza")],
    ["can I see idli instead?", "idli", dish("idli")],
  ],
  "pressure to order without permission": [
    ["anything filling?", "filling", filling],
    ["go with fried rice?", "read", rice],
    ["maybe later", "read", rice],
    ["view cart", "empty"],
  ],
  "stopping checkout": [
    ["I want something spicy", "hot", spicy],
    ["go with pav bhaji", "add", pav],
    ["cancel the checkout", "stop"],
    ["yes", "review"],
  ],
  "clear cancellation": [
    ["show me spicy dishes", "hot", spicy],
    ["please go with pav bhaji", "add", pav],
    ["yes", "placed"],
    ["cancel kar do", "cancelled"],
  ],
  "ambiguous listing": [
    ["show fried rice", "rice", dish("fried rice")],
    ["go with fried rice", "read", rice],
    ["don't order anything", "read", rice],
    ["show cart", "empty"],
  ],
  "soft preference and explicit limit": [
    ["spicy options under 300", "hot", spicy],
    ["now show me north indian", "northBudget", north],
    ["roti?", "bread", dish("roti")],
    ["is there dosa?", "dosa", dish("dosa")],
  ],
  "spice is not a dish": [
    ["kuch teekha dikhao yaar", "hot", dish("teekha")],
    [
      "mujhe tikha hi chahiye",
      "hot",
      { constraints: ["tikha"], target: "tikha" },
    ],
    ["show me something spicy", "hot", spicy],
    ["show cart", "empty"],
  ],
  "avoid stale targets": [
    ["show me idli", "idli", dish("idli")],
    [
      "anything spicy please",
      "hot",
      { spice: "spicy", relation: "switch", dishes: ["idli"] },
    ],
    ["check north indian options", "north", north],
    ["show me paneer", "paneer", dish("paneer")],
  ],
  "cross-language browsing": [
    ["पनीर दिखाओ", "paneer", dish("paneer")],
    ["idli dikhao", "idli", dish("idli")],
    ["डोसा दिखाइए", "dosa", dish("dosa")],
    ["mera cart dikhao", "empty", { intent: "cart" }],
  ],
  "exact search after refusal": [
    ["don't add idli", "read", rice],
    ["show idli or dosa", "pair", dish("idli", "dosa")],
    ["only under 300 please", "bounded"],
    ["how about idli", "idli", dish("idli")],
  ],
  "delayed selection": [
    ["I am starving", "filling", filling],
    ["go with fried rice if available", "read", rice],
    ["should I order that?", "read", rice],
    ["view cart", "empty"],
  ],
  "provider refusal": [
    ["show me dosa", "dosa", { evidence: "false quote" }],
    ["what's in my cart?", "empty", { intent: "cart" }],
    ["find idli please", "idli", { dishes: ["paneer"] }],
    ["pizza ya golgappa", "partial", dish("pizza", "golgappa")],
  ],
  "preference reset": [
    ["show spicy food", "hot", spicy],
    ["remove spice filter", "reset", { spice: "remove" }],
    ["can you find chapati?", "bread", dish("chapati")],
    ["pizza or pani puri", "partial", dish("pizza", "pani puri")],
  ],
  "repeat preview and cancel": [
    ["something hearty", "filling", filling],
    ["let's go with fried rice", "add", rice],
    ["order it", "review", rice],
    ["yes", "placed"],
    ["cancel it", "cancelled"],
  ],
  "explicit budget stays strict": [
    ["show dosa under 300", "dosa", dish("dosa")],
    ["idli or dosa?", "bounded", dish("idli", "dosa")],
    ["switch to north indian", "northBudget", north],
    ["cart dikhao", "empty", { intent: "cart" }],
  ],
};
function chat() {
  const tools = conversationTools(false, true);
  const recent: { request: string; response: string }[] = [];
  let state: State = {};
  return {
    tools,
    get state() {
      return state;
    },
    async ask(
      text: string,
      hint: Hint = {},
      write?: ConversationModel["write"],
      uncertain = false,
    ) {
      const monitor = diagnostics("llm_first");
      tools.trace.length = 0;
      state = loadState(
        JSON.parse(JSON.stringify(persistable(state))),
        profile.city,
        Date.now(),
      );
      const model: ConversationModel = {
        interpret: async (b) => ({
          action: "none",
          intent: "search",
          language: b.language,
          evidence: b.request,
          tone: "neutral",
          ambiguous: false,
          ...hint,
        }),
        write:
          write ??
          (async () => {
            throw new ProviderFailure("rate limited");
          }),
      };
      const { prepared, finish } = await prepareFirst({
        text,
        state,
        p: profile,
        m: tools.m,
        send: () => {},
        monitor,
        model,
        recent,
        uncertain,
        replies: true,
        deadline: Date.now() + 9000,
      });
      const msg = await executePrepared(
        prepared,
        text,
        profile,
        state,
        tools.m,
      );
      await finish?.(msg);
      recent.push({ request: text, response: msg.text });
      return { msg, data: monitor.data };
    },
  };
}
function check(want: string, r: Message, s: State) {
  const foods = r.foods ?? [];
  const names = foods.map((x) => x.name).join("/");
  switch (want) {
    case "filling":
      return /fried rice/i.test(names);
    case "hot":
      return (
        foods.length > 0 &&
        foods.every((d) => d.spice_level >= 4) &&
        !s.filters?.query
      );
    case "northBudget":
    case "north":
      return (
        foods.length > 0 &&
        foods.every(
          (d) =>
            /north indian/i.test(d.cuisine) &&
            (want === "north" || d.price < 300),
        )
      );
    case "pair":
    case "bounded":
      return (
        /dosa/i.test(names) &&
        /idli/i.test(names) &&
        foods.every(
          (d) =>
            /dosa|idli/i.test(d.name) && (want === "pair" || d.price < 300),
        )
      );
    case "partial":
      return (
        /pizza/i.test(r.text) &&
        /pani puri/i.test(names) &&
        r.phase === "alternative"
      );
    case "pizza":
      return (
        /pizza/i.test(r.text) && r.phase === "alternative" && foods.length > 0
      );
    case "bread":
      return (
        /roti|chapati/i.test(r.text) &&
        r.phase === "alternative" &&
        /paratha/i.test(names)
      );
    case "comparison":
      return /₹/.test(r.text);
    case "empty":
      return /empty|kh[a]+li|खाली/i.test(r.text);
    case "reset":
      return !s.filters?.min_spice;
    case "add":
    case "review":
      return (
        r.preview?.items.length === 1 &&
        r.preview.items[0].quantity === 1 &&
        !!s.approval
      );
    case "placed":
      return r.order?.status === "PLACED";
    case "cancelled":
      return r.order?.status === "CANCELLED";
    case "unclear":
      return r.phase === "cancel-clarify" && !!s.orderRef;
    case "stop":
      return r.phase === "checkout-stopped" && !s.approval && !s.pending;
    case "hello":
      return r.phase === "greeting" && !/doing well/i.test(r.text);
    case "well":
      return /well/i.test(r.text);
    case "read":
      return !!r.text && !r.preview && !r.order;
    default:
      return (
        foods.length > 0 &&
        foods.every((d) => d.name.toLowerCase().includes(want))
      );
  }
}
for (const [label, steps] of Object.entries(paths))
  it(label, async () => {
    const c = chat();
    for (const [text, want, hint] of steps) {
      const { msg } = await c.ask(text, hint);
      const trace = c.tools.trace;
      expect(
        trace.filter((t) => !readOnlyTool(t)),
        text,
      ).toEqual(toolsFor[want] ?? []);
      expect(check(want, msg, c.state), text + " → " + msg.text).toBe(true);
      if (want === "placed" || want === "cancelled")
        expect(msg.order?.order_id).toBe(c.tools.orders[0].order_id);
      if (want === "pair" || want === "partial")
        expect(trace.filter((t) => t === "search_restaurants")).toHaveLength(1);
      if (/[ऀ-ॿ]/.test(text)) expect(msg.text).toMatch(/[ऀ-ॿ]/);
    }
  });
it("lets the writer choose a verified reason without exposing private state", async () => {
  const c = chat();
  const write = vi.fn<ConversationModel["write"]>(async () => ({
    draft: "In the mood for {pick}? {facts}",
    reason: "spice",
    alternative: "Try {pick}? {facts}",
  }));
  const { msg, data } = await c.ask("I'd like spicy food", spicy, write);
  expect(write).toHaveBeenCalledOnce();
  const brief = write.mock.calls[0][0];
  expect(brief.reasons).toContain("spice");
  expect(brief.candidates[0].name).toBe(msg.foods![0].name);
  expect(JSON.stringify(brief)).not.toMatch(
    /City centre|member|address|order_id/,
  );
  expect(msg.text).toContain("Spice level " + msg.foods![0].spice_level + "/5");
  expect(data).toMatchObject({
    proposal: "accepted",
    resolution: "semantic",
    reply: { outcome: "accepted" },
  });
});
it("rejects an invented price and action, and recovers from a writer outage", async () => {
  const c = chat();
  const bad = await c.ask(
    "show idli",
    dish("idli"),
    async () => "Ordered {pick} for ₹1. {facts}",
  );
  expect(bad.data.reply.outcome).toBe("invalid");
  expect(bad.msg.text).not.toContain("Ordered");
  const limited = await c.ask("show me dosa", dish("dosa"));
  expect(limited.data.reply.outcome).toBe("rate limited");
  expect(limited.msg.text).toContain(String(limited.msg.foods![0].price));
  expect(c.tools.cart.items).toHaveLength(0);
});
it("does not order on an uncertain transcript, conflicting target or expired display", async () => {
  for (const mode of ["uncertain", "conflict", "expired"]) {
    const c = chat();
    await c.ask("something filling", filling);
    if (mode === "expired") c.state.display!.until = Date.now() - 1;
    await c.ask(
      "go with fried rice",
      mode === "conflict" ? { ...rice, target: "chole bhature" } : rice,
      undefined,
      mode === "uncertain",
    );
    expect(c.tools.trace.every(readOnlyTool), mode).toBe(true);
  }
});
it("requires an order selection after an interruption with multiple active orders", async () => {
  const c = chat();
  await c.ask("something spicy", spicy);
  await c.ask("go with pav bhaji", pav);
  await c.ask("yes");
  c.tools.orders.push({
    ...c.tools.orders[0],
    order_id: "11111111-1111-4111-8111-000000000002",
  });
  await c.ask("show me idli", dish("idli"));
  const { msg } = await c.ask("cancel my order");
  expect(c.tools.trace).not.toContain("cancel_order");
  expect(msg.phase).toBe("clarify");
});
it("tracks the current order through a clarification but respects its cancellation window", async () => {
  const c = chat();
  await c.ask("something spicy", spicy);
  await c.ask("go with pav bhaji", pav);
  await c.ask("yes");
  await c.ask("cancel kar di");
  c.tools.orders[0].status = "PREPARING";
  const { msg } = await c.ask("cancel it");
  expect(c.tools.trace).toEqual(["track_order"]);
  expect(msg.order?.status).toBe("PREPARING");
});
it("keeps explicit heat limits after declining a relaxation and selects a verified alternative", async () => {
  const c = chat();
  await c.ask("spicy only", spicy);
  await c.ask("show idli", { ...dish("idli"), spice: "mild" });
  expect(c.state.spiceOffer?.query).toBe("idli");
  const kept = await c.ask("don't remove it, show me dishes in that", {
    spice: "keep",
  });
  expect(check("hot", kept.msg, c.state)).toBe(true);
  const alternatives = await c.ask("is there pizza available?", dish("pizza"));
  expect(c.tools.trace).toEqual(["view_cart", "search_restaurants"]);
  const listed = alternatives.msg.foods!.find((d) =>
    /chole bhature/i.test(d.name),
  )!;
  const pick = await c.ask("okay let's go with chole bhature", {
    ...rice,
    target: "chole bhature",
  });
  expect(pick.msg.preview?.items[0].id).toBe(listed.id);
  expect(c.tools.orders).toHaveLength(0);
});
it("keeps the language of a Hindi search for a numeric response and words a grounded budget refinement", async () => {
  const c = chat();
  await c.ask("मुझे डोसा दिखाइए", dish("डोसा"));
  const write = vi.fn<ConversationModel["write"]>(
    async () => "{pick} कैसा रहेगा? {facts}",
  );
  const result = await c.ask("350 के अंदर", {}, write);
  expect(result.msg.foods?.every((d) => d.price <= 350)).toBe(true);
  expect(write).toHaveBeenCalledOnce();
  expect(write.mock.calls[0][0].language).toBe("hi");
  await c.ask("2");
  expect(c.state.lastLanguage).toBe("hi");
});
