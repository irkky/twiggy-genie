"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Food } from "@/shared/types/food";
import type { Cart } from "@/shared/types/cart";
import { api } from "@/frontend/services/api-client";
import { show, set, fail, useUI } from "@/frontend/store/ui-store";
export function useShop() {
  const qc = useQueryClient();
  const [busy, working] = useState(false);
  async function update(
    name: import("@/shared/contracts/mcp-tools").Tool,
    body: object = {},
    success?: () => void,
  ) {
    if (busy) return;
    working(true);
    try {
      await api("tool/" + name, body);
      await qc.invalidateQueries({
        queryKey: [name === "cancel_order" ? "orders" : "cart"],
      });
      success?.();
    } catch (e) {
      fail(e);
    } finally {
      working(false);
    }
  }
  function add(d: Food, cart?: Cart, q = 1) {
    if (cart?.items.some((i) => i.restaurant_id !== d.restaurant_id)) {
      set({ selected: d, sheet: "Switch restaurant" });
      return;
    }
    return update("add_to_cart", { dish_id: d.id, quantity: q }, () => {
      if (
        ["Dish details", "Switch restaurant"].includes(useUI.getState().sheet)
      )
        show("");
      set({ notice: d.name + " added to your cart" });
    });
  }
  return { add, update, busy };
}
