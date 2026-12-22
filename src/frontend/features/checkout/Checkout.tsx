"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Cart } from "@/shared/types/cart";
import type { Order } from "@/shared/types/order";
import { api } from "@/frontend/services/api-client";
import { price } from "@/frontend/utils/currency";
import { show, go, set, fail } from "@/frontend/store/ui-store";
import { Button } from "@/frontend/components/ui/Button";
import { ReceiptView } from "./ReceiptView";
export function Checkout({ cart }: { cart: Cart }) {
  const qc = useQueryClient();
  const preview = useQuery({
    queryKey: ["preview", cart.version],
    queryFn: () =>
      api<{ confirmation_id: string; cart: Cart }>("orders/preview", {}),
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 0,
    gcTime: 0,
  });
  const [second, again] = useState(false),
    [busy, work] = useState(false);
  if (!preview.data)
    return <p>{preview.error?.message || "Checking your order…"}</p>;
  const v = preview.data;
  async function place() {
    work(true);
    try {
      const r = await api<{
        order?: Order;
        requires_second_confirmation?: boolean;
      }>("orders", {
        confirmation_id: v.confirmation_id,
        accept_budget: true,
        confirm_high_value: second,
      });
      if (r.requires_second_confirmation) return again(true);
      go("Orders");
      set({ notice: "Order placed successfully" });
      await qc.invalidateQueries();
    } catch (e) {
      fail(e);
      show("");
    } finally {
      work(false);
    }
  }
  return (
    <div className="stack">
      <ReceiptView cart={v.cart} />
      <p>Simulated delivery. No payment will be taken.</p>
      {v.cart.total > v.cart.budget && (
        <b>This exceeds your default budget of {price(v.cart.budget)}.</b>
      )}
      {second && (
        <p role="alert">
          This order exceeds ₹2,000. Confirm once more to continue.
        </p>
      )}
      <Button disabled={busy} onClick={place}>
        {second
          ? "Confirm again"
          : v.cart.total > v.cart.budget
            ? "Approve higher total"
            : "Yes, place order"}{" "}
        · {price(v.cart.total)}
      </Button>
      <Button variant="outline" onClick={() => show("")}>
        Back to cart
      </Button>
    </div>
  );
}
