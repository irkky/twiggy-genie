import { it, expect } from "vitest";
import {
  conversationTools,
  profile,
  menu,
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

const turns = [
  "Hi",
  "How are you?",
  "is there anything like Rice?",
  "is there Lemon Rice also available?",
  "okay order Jeera rice the 1st option for me",
  "yeah order it",
  "cancel it",
  "cancel my order",
  "who is the president of india?",
  "kuchh achha khaane ko hoga?",
  "thik hai kar do orderr",
  "1st wala dish",
  "add kar do",
  "pehla wala karo",
  "thik hai 2 tho add kar do",
  "2 dosa order kar do pichhala wala",
  "suggestion waale ko hi order kar do.",
  "मेरे लिए इडली आडर कर दो।",
  "डोसा ओर्डर कर दो मेरे लिए।",
  "नई मत करो, काट से निकाल दो।",
  "काट, एमटी कर दो।",
  "कार्ट में से सब डिलीट कर दो।",
  "अभी भी वो कार्ट में ही है।",
  "इसे कार्ट में से निकाल दो, क्लियर कार्ट कर दो।",
  "अबे भाई, दिमाग खराब है, क्या तुम्हारा, जो बोल रहे हैं, वो नहीं कर रहे हो, जो नहीं बोल रहे हैं, वो कर रहे हो, हलकट हलकट हो, क्या।",
  "चेक आउट कर दो।",
];
const dosa = menu.find((x) => x.id === "D2114")!;
const second = menu.find((x) => x.id === "D0001")!;
function conversation(state: State = {}, seed = false) {
  const tools = conversationTools(seed ? dosa.id : false, true);
  const { m, trace } = tools;
  const recent: { request: string; response: string }[] = [];
  return {
    tools,
    get state() {
      return state;
    },
    async ask(text: string, mode = "local", uncertain = false) {
      trace.length = 0;
      const monitor = diagnostics(mode === "local" ? "local" : "llm_first");
      const model: ConversationModel = {
        async interpret({ request, language }) {
          if (mode === "outage") throw new ProviderFailure("timeout");
          const action = ["add", "edit", "review"].includes(mode);
          return {
            intent: action ? "action" : mode,
            action: action ? mode : "none",
            language,
            evidence: request,
            tone: "neutral",
            ambiguous: false,
          };
        },
        async write() {
          throw Error("Unexpected wording call");
        },
      };
      const d = await prepareFirst({
        text,
        state,
        m,
        p: profile,
        language: "hi",
        monitor,
        replies: true,
        recent,
        model: mode === "local" ? undefined : model,
        send: () => {},
        deadline: Date.now() + 9000,
        uncertain,
      });
      const msg = await executePrepared(
        d.prepared,
        text,
        profile,
        state,
        m,
        "hi",
      );
      if (d.prepared.readOnly) await d.finish?.(msg);
      state = loadState(
        JSON.parse(JSON.stringify(persistable(state))),
        profile.city,
        Date.now(),
      );
      recent.push({ request: text, response: msg.text });
      return {
        msg,
        trace: [...trace],
        mutations: trace.filter(
          (t) => !readOnlyTool(t) && t !== "preview_order",
        ),
        language: d.prepared.language,
      };
    },
  };
}
it.each(["local", "outage", "scripted"])(
  "replays all 26 mixed-language turns with verified effects (%s)",
  async (mode) => {
    const s = conversation({}, true);
    const proposals =
      "greeting greeting search search add review cancel cancel outside recommend clarify details add add add edit add add add remove clear clear complaint clear complaint cart".split(
        " ",
      );
    const expected: Record<number, string> = {
      5: "add_to_cart",
      6: "place_order",
      7: "cancel_order",
      13: "add_to_cart",
      16: "update_cart_item",
      20: "remove_from_cart",
    };
    let rice = "",
      order = "";
    for (const [i, text] of turns.entries()) {
      const n = i + 1;
      const { msg, mutations, language, trace } = await s.ask(
        text,
        mode === "scripted" ? proposals[i] : mode,
      );
      expect(mutations.join(), text).toBe(expected[n] ?? "");
      expect(language, text).toBe(n <= 9 ? "en" : n <= 17 ? "hinglish" : "hi");
      expect(msg.text, text).toBeTruthy();
      if (n >= 18) expect(msg.text).toMatch(/[\u0900-\u097f]/);
      switch (n) {
        case 1:
        case 2:
          expect(msg.text).toMatch(/hello|hi|well/i);
          break;
        case 3:
          expect(msg.foods?.[0].name).toContain("Jeera Rice");
          rice = msg.foods![0].id;
          break;
        case 4:
          expect(msg.foods?.[0].name).toContain("Lemon Rice");
          break;
        case 5:
          expect(msg.preview?.items[0].id).toBe(rice);
          break;
        case 6:
          order = msg.order!.order_id;
          expect(msg.order!.summary.items[0].id).toBe(rice);
          break;
        case 7:
        case 8:
          expect(msg.order).toMatchObject({
            order_id: order,
            status: "CANCELLED",
          });
          break;
        case 9:
          expect(msg.phase).toBe("outside");
          break;
        case 10:
          expect(msg.foods?.[0].id).toBe(dosa.id);
          break;
        case 11:
          expect(msg.phase).toBe("clarify");
          break;
        case 12:
          expect(s.state.focus).toBe(dosa.id);
          break;
        case 13:
        case 14:
        case 16:
        case 17:
        case 19:
          expect(msg.preview?.items[0]).toMatchObject({
            id: dosa.id,
            quantity: n < 16 ? 1 : 2,
          });
          expect(msg.phase).toBe("confirm");
          break;
        case 15:
          expect(msg.text).toMatch(/total.*2.*aur/i);
          break;
        case 18:
          expect(trace).toContain("search_restaurants");
          expect(msg.text).toContain("बजट");
          break;
        case 20:
          expect(msg.preview?.items).toHaveLength(0);
          expect(s.state.pending).toBeUndefined();
          break;
        case 25:
          expect(msg.phase).toBe("complaint");
          break;
        default:
          expect(trace).toContain("view_cart");
          expect(msg.text).toMatch(/खाली|कोई आइटम नहीं/);
      }
    }
    expect(s.tools.orders).toHaveLength(2);
  },
);
const shown = (): State => ({
  city: profile.city,
  options: [dosa, second],
  suggestedId: dosa.id,
  topic: "offers",
  display: { revision: 1, until: Date.now() + 60000 },
});
const choose = [
  "1st wala dish",
  "second wali dish",
  "pehla waala",
  "doosra waala",
  "first option",
  "second item",
  "पहला वाला",
  "दूसरा वाला",
  "select the first dish",
  "pick the second dish",
];
const add = [
  "add kar do",
  "please add it",
  "add that one",
  "इसे डाल दो",
  "isko add karo",
];
it.each(
  choose.flatMap((choice, i) =>
    add.map((command) => [choice, command, i % 2 ? second : dosa] as const),
  ),
)("keeps %s focused for %s", async (choice, command, want) => {
  const s = conversation(shown());
  const first = await s.ask(choice);
  expect(first.mutations).toEqual([]);
  if (/wa+l[aei]/.test(choice)) expect(first.language).toBe("hinglish");
  const { msg, mutations } = await s.ask(command, "add");
  expect(mutations).toEqual(["add_to_cart"]);
  expect(msg.preview?.items[0].id).toBe(want.id);
});
it.each(
  [
    "order your suggestion",
    "add the one you suggested",
    "suggestion waale ko order karo",
    "recommended one add kar do",
    "order your recommendation",
    "add what you suggested",
    "add your pick",
    "suggested dish order kar do",
    "order the recommended item",
    "order the suggested one",
  ].flatMap((text) =>
    ["", "please ", "kindly "].map((prefix) => prefix + text),
  ),
)("uses the verified recommendation for %s", async (text) => {
  const s = conversation(shown());
  const { msg } = await s.ask(text);
  expect(msg.preview?.items[0].id).toBe(dosa.id);
});
const clears = [
  "clear my cart",
  "empty the basket",
  "cart khali kar do",
  "cart ko clear karo",
  "remove everything from my cart",
  "कार्ट खाली करो",
  "कार्ट में से सब डिलीट कर दो",
  "काट एमटी कर दो",
  "क्लियर कार्ट कर दो",
  "कार्ट से सब निकाल दो",
];
it.each(
  clears.flatMap((text) => ["", "please ", "कृपया "].map((p) => p + text)),
)("requires a separate clear confirmation for %s", async (text) => {
  const s = conversation(shown());
  await s.ask("add the second one");
  const { msg, mutations } = await s.ask(text);
  expect(msg.phase).toBe("clear-confirm");
  expect(mutations).toEqual([]);
  expect(s.state.pending).toBeUndefined();
  expect((await s.ask("हाँ")).mutations).toEqual(["clear_cart"]);
  expect(s.tools.cart.items).toHaveLength(0);
  expect((await s.ask("yes")).mutations).toEqual([]);
});
it.each(
  [
    "cart se hata do",
    "remove that",
    "remove it from my cart",
    "कार्ट से निकाल दो",
    "इसे कार्ट में से हटा दो",
    "इसको हटा दो",
    "इसे निकाल दो",
    "isko hata do",
    "इसे कार्ट से निकाल दीजिए",
    "इसे डिलीट करो",
  ].flatMap((text) => ["", "please "].map((p) => p + text)),
)("removes only the selected line for %s", async (text) => {
  const s = conversation(shown());
  await s.ask("add first");
  const { mutations } = await s.ask(text);
  expect(mutations).toEqual(["remove_from_cart"]);
  expect(s.tools.cart.items).toHaveLength(0);
});
it.each(
  [
    "clear cart",
    "cancel it",
    "remove that",
    "order two of the first one",
    "yes",
    "हाँ",
    "इसे कार्ट से निकालो",
    "पहला वाला ऑर्डर कर दो",
    "checkout",
    "order cancel kar do",
  ].flatMap((text) => [text, text + "!"]),
)("does not authorize an uncertain transcript of %s", async (text) => {
  const s = conversation(shown());
  await s.ask("add first");
  const { msg, mutations } = await s.ask(text, "add", true);
  expect(mutations).toEqual([]);
  expect(msg.phase).toBe("clarify");
  expect(s.state.pending).toBeUndefined();
  expect(s.tools.cart.items[0].id).toBe(dosa.id);
});
it("does not remove an unrelated cart line when a different dish is focused", async () => {
  const s = conversation({ ...shown(), focus: second.id });
  await s.tools.m.call("add_to_cart", { dish_id: dosa.id, quantity: 1 });
  const { msg, mutations } = await s.ask("remove that");
  expect(msg.phase).toBe("clarify");
  expect(mutations).toEqual([]);
  expect(s.tools.cart.items[0].id).toBe(dosa.id);
});
it("rejects confirmation if cart version or topic changed", async () => {
  const s = conversation(shown());
  await s.ask("add first");
  await s.ask("empty cart");
  await s.tools.m.call("update_cart_item", { dish_id: dosa.id, quantity: 2 });
  expect((await s.ask("yes")).mutations).toEqual([]);
  await s.ask("clear my cart");
  await s.ask("what is dosa made of?");
  expect((await s.ask("yes")).mutations).toEqual([]);
  expect(s.tools.cart.items[0].quantity).toBe(2);
});
it.each(["total", "aur"])(
  "resolves quantity clarification with %s",
  async (answer) => {
    const s = conversation(shown());
    await s.ask("add first");
    await s.ask("2 tho add kar do");
    await s.ask(answer);
    expect(s.tools.cart.items[0].quantity).toBe(answer === "total" ? 2 : 3);
  },
);
