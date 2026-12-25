import { personalDelivery } from "../../../shared/recommendations";
import type { Cart } from "../../../shared/types/cart";
import { check } from "../../domain/problem";
import { cartSummary } from "./conversation";
import { fits } from "./preferences";
import type { Food } from "../../../shared/types/food";
import type { Profile } from "../../../shared/types/profile";
import type { Message } from "../../../shared/types/message";
import type { State, MCP } from "./agent-types";
export function cartActions(
  p: Profile,
  s: State,
  m: MCP,
  hi: boolean,
  say: (text: string, extra?: Partial<Message>) => Message,
  initial?: Cart,
) {
  const cart = async () => (initial ??= (await m.call("view_cart")).cart);
  const preview = async (change?: string, updated?: Cart) => {
    const c = updated ?? (await m.call("view_cart")).cart;
    if (!c.items.length)
      return say("Your cart is empty. What would you like to eat?");
    if (!c.host || (c.group && !c.locked))
      return say(
        "The group host can lock the cart and review everyone’s items.",
        { preview: c },
      );
    if (s.cap != null && c.total > s.cap)
      return say(
        "That would exceed your ₹" +
          s.cap +
          " spending limit. Would you like a smaller portion?",
        { preview: c },
      );
    if (c.items.some((item) => !fits(item, s, p)))
      return say(
        "An item no longer matches your food preferences or delivery time. Please change it before checkout.",
        { preview: c },
      );
    const v = await m.call("preview_order");
    check(c.version === v.cart.version, "The cart changed. Preview it again.");
    s.pending = v.confirmation_id;
    if (v.expires_at)
      s.approval = {
        version: v.cart.version,
        until: Date.parse(v.expires_at),
        revision: (s.tracking?.revision ?? 0) + 1,
      };
    s.second = false;
    s.focus = undefined;
    s.browse = undefined;
    s.topic = "cart";
    s.options = undefined;
    s.swap = undefined;
    const item = c.items[0];
    const summary =
      change ??
      (c.items.length === 1
        ? item.quantity + " × " + item.name + " from " + item.restaurant + "."
        : cartSummary(c));
    const totals =
      change || c.items.length === 1
        ? " Your total is ₹" +
          c.total +
          ". Estimated delivery is " +
          c.eta +
          " minutes."
        : "";
    const ask = v.over_budget
      ? " This exceeds your ₹" +
        v.cart.budget +
        " default budget. Approve the higher total and place the order?"
      : " Shall I place the order?";
    return say(
      hi && !v.over_budget
        ? c.items.map((x) => x.quantity + " × " + x.name).join(", ") +
            ". Total ₹" +
            c.total +
            " hai. Delivery mein lagbhag " +
            c.eta +
            " minute lagenge. Order confirm karu?"
        : summary + totals + ask,
      { preview: c, phase: "confirm" },
    );
  };
  const select = async (d: Food, q: number) => {
    if (s.display && s.options?.some((x) => x.id === d.id)) {
      const fresh = (
        await m.call("get_menu", { restaurant_id: d.restaurant_id })
      ).dishes.find((x) => x.id === d.id);
      if (!fresh?.open || fresh.price !== d.price || !fits(fresh, s, p)) {
        s.options = undefined;
        s.focus = undefined;
        return say(
          "That choice has changed. Please request fresh options before adding it.",
          { phase: "clarify" },
        );
      }
      d = fresh;
    }
    if (!fits(d, s, p))
      return say(
        "That dish doesn’t meet your current preferences or delivery time. Would you like other options?",
        { phase: "clarify" },
      );
    const c = await cart(),
      old = c.items.find((x) => x.id === s.swap && x.mine);
    check(
      !s.swap || old,
      "The item changed. Please choose a replacement again.",
    );
    if (c.items.some((x) => x !== old && x.restaurant_id !== d.restaurant_id)) {
      return say(
        "That’s from " +
          d.restaurant +
          ". Your cart is from " +
          c.items[0].restaurant +
          ". I can look for options from the same restaurant, or you can clear the cart to switch.",
        { phase: "clarify", preview: c },
      );
    }
    const total = c.total + d.price * q - (old ? old.price * old.quantity : 0);
    if (s.cap != null && total > s.cap)
      return say(
        "That comes to ₹" +
          total +
          ", above your ₹" +
          s.cap +
          " limit. Would you like a smaller quantity?",
      );
    const { cart: updated } = old
      ? await m.call("replace_cart_item", {
          dish_id: old.id,
          replace_with: d.id,
          quantity: q,
        })
      : await m.call("add_to_cart", { dish_id: d.id, quantity: q });
    s.ref = d.id;
    return preview(
      old
        ? "I swapped " +
            old.name +
            " for " +
            q +
            " × " +
            d.name +
            " from " +
            d.restaurant +
            "."
        : undefined,
      updated,
    );
  };
  const usual = async (
    c: Cart,
    commit: boolean,
    quantity?: number,
    orderId?: string,
  ) => {
    s.focus = undefined;
    s.topic = "offers";
    s.browse = undefined;
    s.options = undefined;
    s.swap = undefined;
    const latest = (await m.call("get_order_history")).orders.find(
      (o) => personalDelivery(o) && (!orderId || o.order_id === orderId),
    );
    if (!latest)
      return say(
        "I don’t have a completed personal order yet. What would you like today?",
        { phase: "clarify" },
      );
    const items = latest.summary.items;
    const { dishes } = await m.call("get_menu", {
      restaurant_id: items[0].restaurant_id,
    });
    const available = items.flatMap((item) => {
      const dish = dishes.find((d) => d.id === item.id && fits(d, s, p));
      return dish ? [dish] : [];
    });
    if (available.length !== items.length) {
      s.options = available.slice(0, 3);
      s.qty = 1;
      return say(
        available.length
          ? "Only part of your recent order is available with your current preferences. Which dish would you like?"
          : "Your recent order is unavailable with your current preferences. What else would you like?",
        { foods: s.options, phase: "clarify" },
      );
    }
    const single = items.length === 1;
    const qty = single ? (quantity ?? items[0].quantity) : 1;
    const total = available.reduce(
      (sum, d, i) => sum + d.price * (single ? qty : items[i].quantity),
      0,
    );
    if (commit) {
      if (c.group)
        return say("Switch to your personal cart to repeat your recent order.");
      if (c.items.length) {
        if (
          c.items.length === items.length &&
          items.every((item) =>
            c.items.some(
              (x) =>
                x.id === item.id &&
                x.quantity === (single ? qty : item.quantity),
            ),
          )
        )
          return preview();
        return say(
          "Your cart already has items. Clear it first to repeat your recent order.",
          { preview: c },
        );
      }
      if (s.cap != null && total > s.cap)
        return say(
          "Your recent order comes to ₹" +
            total +
            ", which would exceed your ₹" +
            s.cap +
            " limit. Would you like a cheaper option?",
        );
      if (single) return select(available[0], qty);
      if (quantity == null) {
        await m.call("reorder", { order_id: latest.order_id });
        return preview();
      }
    }
    s.options = available.slice(0, 3);
    s.qty = quantity ?? qty;
    return say(
      single
        ? "Your recent order was " +
            items[0].quantity +
            " × " +
            available[0].name +
            " from " +
            available[0].restaurant +
            ". Shall I add it for ₹" +
            total +
            "?"
        : "Which dish from your recent order would you like?",
      { foods: s.options, phase: "suggest" },
    );
  };
  return { preview, select, cart, usual };
}
