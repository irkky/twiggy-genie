import { resolveCatalogue } from "../catalogue-resolution";
import type { Objective } from "../nlu/classify";
import type { State, MCP } from "./agent-types";
import type { Food } from "../../../shared/types/food";
import type { Profile } from "../../../shared/types/profile";
import type { Message } from "../../../shared/types/message";
import { applyPreferences, fits } from "./preferences";
import { cartSummary, description } from "./conversation";
import { names } from "../nlu/actions";

// Restrict compound writes to explicit, fully consumed commands. The same MCP
// services still validate ownership, group rules and availability on each call.
function supported(n: Objective) {
  const t = n.parsed.canonical.replace(/[. !]+$/, "").replace(/^please /, "");
  switch (n.id) {
    case "cart":
      return /^(?:(?:show|view|check|display|list|what is|how much is|what's in|what's|tell me) (?:me )?)?(?:the |my |our )?(?:cart|basket|bag|(?:cart )?total)$/.test(
        t,
      );
    case "clear":
      return /^clear (?:my |the )?cart$|^empty (?:my |the )?cart$/.test(t);
    case "remove":
      return (
        !!n.entities.dish &&
        /^remove (?:the |my )?ITEM(?: from (?:my |the )?cart)?$/.test(
          t.replace(names, "ITEM"),
        )
      );
    case "add":
      return (
        n.status === "conditional" ||
        /^add (?:it|that)$/.test(t) ||
        (!!n.entities.dish &&
          /^add (?:a |an |the |(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|teen) )?ITEM(?: to (?:my |the )?cart)?$/.test(
            t.replace(names, "ITEM"),
          ))
      );
    case "search":
    case "recommend":
    case "restaurants":
      return (
        n.targets.length <= 1 &&
        !/\b(?:order|add|remove|place|clear|confirm|cancel|buy|extra|except|instead)\b/.test(
          t,
        )
      );
    case "history":
    case "track":
      return !/\b(?:add|remove|place|clear|confirm|cancel|buy)\b/.test(t);
    default:
      return false;
  }
}
export async function sequence(
  nodes: Objective[],
  p: Profile,
  s: State,
  m: MCP,
  hi: boolean,
): Promise<Message> {
  const say = (text: string, extra: Partial<Message> = {}): Message => ({
    role: "assistant",
    text,
    phase: "sequence",
    ...extra,
  });
  const local = (en: string, hindi: string) => (hi ? hindi : en);
  const stop = (reason: string) =>
    say(reason + local(" No cart changes were made.", " कार्ट नहीं बदला।"));
  if (!nodes.every(supported))
    return stop(
      local(
        "Please ask for these actions separately.",
        "कृपया ये काम अलग-अलग कहें।",
      ),
    );
  const planned = new Map<number, Food[]>();
  const lines: string[] = [];
  let index = 0;
  let last: Message["preview"];
  let foods: Food[] | undefined;
  let executing = false;
  try {
    const initial = (await m.call("view_cart")).cart;
    let version = initial.version;
    let remaining = initial.items.slice();
    let total = initial.total;
    let restaurant = remaining[0]?.restaurant_id;
    // Resolve every target before the first write, including conditional references.
    for (const [i, n] of nodes.entries()) {
      index = i;
      const target = n.entities.dish ?? n.targets[0];
      if (n.id === "remove") {
        const found = remaining.filter(
          (x) => x.mine && target && x.name.toLowerCase().includes(target),
        );
        if (found.length !== 1)
          return stop(
            local("Which cart item should I remove?", "कार्ट से क्या हटाऊँ?"),
          );
        planned.set(i, found);
        remaining = remaining.filter((x) => x !== found[0]);
        total -= found[0].quantity * found[0].price;
        restaurant = remaining[0]?.restaurant_id;
        continue;
      }
      if (!["add", "search", "recommend", "restaurants"].includes(n.id))
        continue;
      const scope: State = {
        cap: s.cap,
        omitted: s.omitted,
        filters: s.filters,
        unitCap: s.unitCap,
      };
      applyPreferences(n.limits, scope);
      const adding = n.id === "add";
      const qty = n.parsed.action.quantity ?? 1;
      const max = Math.min(
        scope.unitCap ?? Infinity,
        Math.floor(((scope.cap ?? p.budget) - total) / qty),
      );
      let candidates: Food[];
      if (adding && !target) {
        const prev = nodes[i - 1];
        if (
          !prev ||
          prev.id !== "search" ||
          (prev.parsed.action.quantity && prev.parsed.action.quantity !== 1)
        )
          return stop(local("Which dish should I add?", "कौन सा व्यंजन जोड़ूँ?"));
        candidates = planned.get(i - 1) ?? [];
      } else {
        const query = n.entities.restaurant ?? target;
        const found = await m.call("search_restaurants", {
          ...scope.filters,
          query,
          cuisine: n.entities.cuisine,
          restaurant_id: restaurant,
          max_price: max,
          limit: 120,
        });
        if (
          found.dishes.length >= 120 &&
          nodes.some((node) => node.id === "add")
        )
          return stop(
            local("Please narrow your search.", "कृपया खोज और सीमित करें।"),
          );
        candidates = found.dishes.filter(
          (d) =>
            (!target || d.name.toLowerCase().includes(target)) &&
            (!n.entities.serving ||
              d.name.toLowerCase().endsWith("(" + n.entities.serving + ")")),
        );
      }
      candidates = candidates.filter(
        (d) =>
          d.open &&
          d.price <= max &&
          (!restaurant || restaurant === d.restaurant_id) &&
          fits(d, scope, p),
      );
      if (!candidates.length)
        return stop(
          local(
            "No available dish meets those conditions.",
            "इन शर्तों से मेल खाता व्यंजन नहीं मिला।",
          ),
        );
      if (adding) {
        const term = target ?? nodes[i - 1]?.entities.dish;
        const linked = term
          ? resolveCatalogue(term, candidates, {
              variant: n.entities.serving ?? nodes[i - 1]?.entities.serving,
            })
          : undefined;
        if (linked?.selected) candidates = [linked.selected];
        if (!linked?.selected) {
          s.options = candidates.slice(0, 3);
          s.topic = "offers";
          s.qty = qty;
          s.focus = undefined;
          return {
            ...stop(
              local(
                "Several dishes match. Which one should I add?",
                "कई विकल्प हैं। कौन सा जोड़ूँ?",
              ),
            ),
            foods: s.options,
          };
        }
        restaurant = candidates[0].restaurant_id;
        total += qty * candidates[0].price;
      }
      planned.set(i, candidates);
    }
    executing = true;
    s.options = undefined;
    s.focus = undefined;
    s.ref = undefined;
    s.browse = undefined;
    s.qty = undefined;
    s.topic = undefined;
    for (const [i, n] of nodes.entries()) {
      index = i;
      const dish = planned.get(i)?.[0];
      if (n.id === "history" || n.id === "track") {
        const recent = (await m.call("get_order_history")).orders[0];
        const order =
          recent && n.id === "track"
            ? (await m.call("track_order", { order_id: recent.order_id })).order
            : recent;
        lines.push(
          order
            ? local("Latest order", "पिछला ऑर्डर") +
                " ₹" +
                order.summary.total +
                " · " +
                order.status
            : local("No recent orders.", "कोई पिछला ऑर्डर नहीं है।"),
        );
        continue;
      }
      if (n.execution === "read" && dish) {
        applyPreferences(n.limits, s);
        s.filters = {
          ...s.filters,
          query: n.entities.dish ?? n.targets[0],
          cuisine: n.entities.cuisine,
        };
        foods = planned.get(i)!.slice(0, 3);
        s.options = foods;
        s.topic = "offers";
        s.qty = n.parsed.action.quantity ?? 1;
        lines.push(
          hi
            ? dish.name + " ₹" + dish.price * s.qty + " · " + dish.eta + " मिनट"
            : description(dish, s.qty),
        );
        continue;
      }
      const current = (await m.call("view_cart")).cart;
      if (current.version !== version) throw Error("Cart changed");
      if (n.id === "cart") {
        last = current;
        lines.push(
          hi
            ? current.items.map((x) => x.quantity + " × " + x.name).join(", ") +
                " कुल ₹" +
                current.total
            : current.items.length
              ? current.items
                  .map((x) => x.quantity + " × " + x.name)
                  .join(", ") +
                ". " +
                cartSummary(current)
              : cartSummary(current),
        );
        continue;
      }
      const qty = n.parsed.action.quantity ?? 1;
      if (n.id === "clear") {
        last = (await m.call("clear_cart")).cart;
        if (last.items.length) throw Error("Cart not empty");
        lines.push(local("Cart cleared.", "कार्ट खाली किया।"));
      } else if (n.id === "remove" && dish) {
        last = (await m.call("remove_from_cart", { dish_id: dish.id })).cart;
        if (last.items.some((x) => x.id === dish.id && x.mine))
          throw Error("Removal not confirmed");
        lines.push(dish.name + local(" removed.", " हटाया।"));
      } else if (n.id === "add" && dish) {
        const old =
          current.items.find((x) => x.mine && x.id === dish.id)?.quantity ?? 0;
        last = (
          await m.call("add_to_cart", { dish_id: dish.id, quantity: qty })
        ).cart;
        if (
          last.items.find((x) => x.id === dish.id && x.mine)?.quantity !==
          old + qty
        )
          throw Error("Addition not confirmed");
        lines.push(qty + " × " + dish.name + local(" added.", " जोड़ा।"));
        s.ref = dish.id;
      } else throw Error("Unsupported operation");
      version = last.version;
      s.topic = "cart";
      s.options = undefined;
      foods = undefined;
    }
    return say(lines.join(" "), { preview: last, foods });
  } catch {
    const skipped = executing ? nodes.length - index - 1 : nodes.length;
    const failure = executing
      ? local("Could not confirm step ", "चरण की पुष्टि नहीं हुई ")
      : local("Could not check step ", "चरण की जाँच नहीं हुई ");
    return say(
      [
        ...lines,
        failure +
          (index + 1) +
          " (" +
          nodes[index].id +
          "). " +
          local("Skipped steps: ", "छूटे चरण: ") +
          skipped +
          local(". Check your cart before retrying.", "। पहले अपना कार्ट जाँचें।"),
      ].join(" "),
      { phase: "partial" },
    );
  }
}
