import { check } from "../../domain/problem";
import { allowed } from "../../domain/policies/dietary-policy";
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
) {
  const cart = async () => (await m.call("view_cart")).cart;
  const preview = async () => {
    const c = await cart();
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
    if (
      s.filters &&
      c.items.some(
        (item) =>
          !allowed(item, {
            diet: s.filters?.diet ?? p.diet,
            allergens: s.filters?.exclude_allergens ?? [],
          }),
      )
    )
      return say(
        "Your cart conflicts with the food preferences in this chat. Please remove the conflicting items first.",
      );
    const v = await m.call("preview_order");
    check(c.version === v.cart.version, "The cart changed. Preview it again.");
    s.pending = v.confirmation_id;
    s.second = false;
    s.options = undefined;
    s.swap = undefined;
    return say(
      (v.over_budget
        ? "This exceeds your ₹" + v.cart.budget + " default budget. "
        : "") +
        (hi
          ? "Total ₹" + c.total + " hai. Order confirm karu?"
          : "Your total is ₹" +
            c.total +
            ". " +
            (v.over_budget
              ? "Approve this higher total and place the order?"
              : "Shall I place the order?")),
      { preview: c, phase: "confirm" },
    );
  };
  const select = async (d: Food, q: number) => {
    const c = await cart(),
      old = c.items.find((x) => x.id === s.swap && x.mine);
    check(
      !s.swap || old,
      "The item changed. Please choose a replacement again.",
    );
    const total = c.total + d.price * q - (old ? old.price * old.quantity : 0);
    if (s.cap != null && total > s.cap)
      return say(
        "That comes to ₹" +
          total +
          ", above your ₹" +
          s.cap +
          " limit. Would you like a smaller quantity?",
      );
    if (old)
      await m.call("replace_cart_item", {
        dish_id: old.id,
        replace_with: d.id,
        quantity: q,
      });
    else await m.call("add_to_cart", { dish_id: d.id, quantity: q });
    s.ref = d.id;
    return preview();
  };
  return { preview, select, cart };
}
