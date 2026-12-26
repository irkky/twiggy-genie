"use client";
import {
  useIsMutating,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type { Order } from "@/shared/types/order";
import { price } from "@/frontend/utils/currency";
import type { Food } from "@/shared/types/food";
import type { Cart } from "@/shared/types/cart";
import { api } from "@/frontend/services/api-client";
import { show, set, fail, useUI } from "@/frontend/store/ui-store";
import { enqueue, usePendingCart } from "./cartQueue";

export function useShop() {
  const qc = useQueryClient();
  const pending = usePendingCart((s) => !!s.cart);
  const changingProfile = useIsMutating({ mutationKey: ["profile-save"] }) > 0;
  const sending = useUI((s) => !!s.sending) || changingProfile;
  const cancel = useMutation({
    mutationFn: (body: object) => api("tool/cancel_order", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["orders"] }),
    onError: fail,
  });
  const busy = pending || sending || cancel.isPending;
  function update(
    name:
      | "cancel_order"
      | "reorder"
      | "update_cart_item"
      | "remove_from_cart"
      | "clear_cart",
    body: Parameters<typeof enqueue>[1]["body"] = {},
    success?: () => void,
  ) {
    if (name === "cancel_order") return cancel.mutate(body);
    if (sending) return;
    // New optimistic lines have no member id yet. The API defaults to the current user.
    enqueue(qc, {
      name,
      body: { ...body, member: body.member || undefined },
      success,
    });
  }
  function add(d: Food, cart?: Cart, q = 1) {
    if (cart?.items.some((i) => i.restaurant_id !== d.restaurant_id)) {
      set({ selected: d, sheet: "Switch restaurant" });
      return;
    }
    if (sending) return;
    if (["Dish details", "Switch restaurant"].includes(useUI.getState().sheet))
      show("");
    enqueue(qc, {
      name: "add_to_cart",
      body: { dish_id: d.id, quantity: q },
      dish: d,
      success: () => {
        set({ notice: d.name + " added to your cart" });
      },
    });
  }
  function swap(line: Cart["items"][number], dish: Food) {
    if (
      busy ||
      usePendingCart.getState().cart ||
      !line.mine ||
      line.restaurant_id !== dish.restaurant_id
    )
      return;
    enqueue(qc, {
      name: "replace_cart_item",
      dish,
      body: { dish_id: line.id, replace_with: dish.id },
    });
  }
  function reorder(order: Order) {
    const cart = qc.getQueryData<Cart>(["cart"]);
    if (!cart || busy) return;
    if (cart.group || cart.items.length || cart.locked) {
      set({
        sheet: "Your cart",
        notice: {
          error: cart.group
            ? "Leave the group to reorder into a personal cart."
            : "Review your current cart first. Reorder needs an empty cart.",
        },
      });
      return;
    }
    update("reorder", { order_id: order.order_id }, () => {
      const current = qc.getQueryData<Cart>(["cart"]);
      const changed = current && current.total !== order.summary.total;
      set({
        sheet: "Your cart",
        notice: changed
          ? "Previous total " +
            price(order.summary.total) +
            " · Now " +
            price(current.total) +
            " before offers. Review before ordering."
          : "Items restored at current prices. Review before ordering.",
      });
    });
  }
  return {
    add,
    swap,
    reorder,
    update,
    busy,
    editing: sending || cancel.isPending,
  };
}
