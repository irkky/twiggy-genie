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
  const back = (
    <Button
      variant="outline"
      disabled={busy}
      onClick={() =>
        show(window.matchMedia("(max-width: 970px)").matches ? "Your cart" : "")
      }
    >
      Back to cart
    </Button>
  );
  if (preview.error)
    return (
      <div className="stack">
        <p role="alert">{preview.error.message}</p>
        <Button
          disabled={preview.isFetching}
          onClick={() => void preview.refetch()}
        >
          Retry review
        </Button>
        {back}
      </div>
    );
  if (!preview.data) return <p role="status">Checking your order…</p>;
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
        {busy
          ? "Placing order…"
          : second
            ? "Confirm again"
            : v.cart.total > v.cart.budget
              ? "Approve higher total"
              : "Yes, place order"}{" "}
        · {price(v.cart.total)}
      </Button>
      {back}
    </div>
  );
}
