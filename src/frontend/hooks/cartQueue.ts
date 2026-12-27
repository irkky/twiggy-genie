import { create } from "zustand";
import type { QueryClient } from "@tanstack/react-query";
import type { Food } from "@/shared/types/food";
import type { Cart } from "@/shared/types/cart";
import { api } from "@/frontend/services/api-client";
import { cartEffect } from "@/frontend/sound/feedback";
import { fail } from "@/frontend/store/ui-store";

type Edit = {
  name:
    | "add_to_cart"
    | "replace_cart_item"
    | "update_cart_item"
    | "remove_from_cart"
    | "clear_cart"
    | "reorder";
  body: {
    dish_id?: string;
    replace_with?: string;
    quantity?: number;
    member?: string;
    order_id?: string;
  };
  dish?: Food;
  success?: () => void;
};

export function project(cart: Cart, { name, body, dish }: Edit): Cart {
  if (cart.locked || name === "reorder") return cart;
  const items = cart.items.slice();
  const index = items.findIndex(
    (x) =>
      x.id === body.dish_id &&
      (body.member ? x.member === body.member : x.mine),
  );
  if (name === "clear_cart") {
    return totals(cart, cart.host ? [] : items.filter((x) => !x.mine));
  }
  if (name === "add_to_cart" && dish) {
    if (index < 0)
      items.push({
        ...dish,
        quantity: body.quantity ?? 1,
        mine: true,
        member: "",
        by: "You",
      });
    else
      items[index] = {
        ...items[index],
        quantity: items[index].quantity + (body.quantity ?? 1),
      };
  } else if (index >= 0) {
    if (name === "replace_cart_item" && dish) {
      items[index] = { ...items[index], ...dish };
    } else if (name === "remove_from_cart") items.splice(index, 1);
    else if (name === "update_cart_item" && body.quantity)
      items[index] = { ...items[index], quantity: body.quantity };
  }
  return totals(cart, items);
}

function totals(cart: Cart, items: Cart["items"]): Cart {
  return {
    ...cart,
    items,
    total: items.reduce((sum, x) => sum + x.quantity * x.price, 0),
    eta: Math.max(0, ...items.map((x) => x.eta)),
  };
}

// Only the overlay is speculative. The query cache always holds a confirmed cart.
export const usePendingCart = create<{ cart?: Cart }>(() => ({}));
const edits: Edit[] = [];
const key = ["cart"];
export function enqueue(qc: QueryClient, edit: Edit) {
  if (!edits.length && usePendingCart.getState().cart) return;
  const confirmed = qc.getQueryData<Cart>(key);
  if (!confirmed || confirmed.locked) return;
  const active = edits.length > 0;
  if (
    active &&
    (confirmed.group || edits[0].name === "reorder" || edit.name === "reorder")
  )
    return;
  const last = edits.at(-1);
  // Replace a queued absolute quantity, never an in-flight request.
  if (
    edits.length > 1 &&
    last?.name === "update_cart_item" &&
    edit.name === last.name &&
    last.body.dish_id === edit.body.dish_id
  )
    edits[edits.length - 1] = edit;
  else edits.push(edit);
  usePendingCart.setState({ cart: edits.reduce(project, confirmed) });
  if (!active) void drain(qc);
}
async function drain(qc: QueryClient) {
  while (edits.length) {
    const { name, body, success } = edits[0];
    try {
      await qc.cancelQueries({ queryKey: key });
      // Generate once per dispatched edit, after absolute quantities coalesce.
      const { cart } = await api<{ cart: Cart }>(
        "tool/" + name,
        body,
        "POST",
        undefined,
        crypto.randomUUID?.(),
      );
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<Cart>(key);
      qc.setQueryData(key, cart);
      cartEffect(before, cart);
      edits.shift();
      usePendingCart.setState({
        cart: edits.length ? edits.reduce(project, cart) : undefined,
      });
    } catch (e) {
      // Later commands may depend on a failed add. Never replay them.
      edits.length = 0;
      fail(e);
      await qc.invalidateQueries({ queryKey: key });
      usePendingCart.setState({ cart: undefined });
      return;
    }
    // A switch-restaurant callback can start a new queue.
    const more = edits.length > 0;
    success?.();
    if (!more) return;
  }
}
