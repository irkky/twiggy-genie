"use client";
import { useState, useContext } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Cart } from "@/shared/types/cart";
import type { Order } from "@/shared/types/order";
import { api } from "@/frontend/services/api-client";
import { price } from "@/frontend/utils/currency";
import { show, go, set, fail } from "@/frontend/store/ui-store";
import { Button } from "@/frontend/components/ui/Button";
import { usePendingCart } from "@/frontend/hooks/cartQueue";
import { saveProfile } from "../authentication/profile";
import { ReceiptView } from "./ReceiptView";
import { offers } from "@/shared/offers";
import { Budget } from "../cart/Budget";
import { SavedContext } from "../authentication/SaveButton";
export function Checkout({ cart }: { cart: Cart }) {
  const qc = useQueryClient();
  const addresses = useContext(SavedContext)?.addresses;
  const [coupon, choose] = useState<string>();
  const syncing = usePendingCart((s) => !!s.cart);
  const preview = useQuery({
    enabled: !syncing && cart.items.length > 0,
    queryKey: ["preview", cart.version, coupon],
    queryFn: () =>
      api<{ confirmation_id: string; cart: Cart }>("orders/preview", {
        coupon,
      }),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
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
        {coupon && (
          <Button variant="outline" onClick={() => choose(undefined)}>
            Remove offer
          </Button>
        )}{" "}
        {back}
      </div>
    );
  if (!cart.items.length)
    return (
      <div className="stack">
        <p role="status">Your cart is empty.</p>
        {back}
      </div>
    );
  if (syncing || !preview.data)
    return (
      <div className="stack checkoutReview">
        <p role="status">
          {syncing ? "Saving cart changes…" : "Checking your order…"}
        </p>
        <ReceiptView cart={cart} />
        <Budget cart={cart} />
        <Button disabled>Checking total…</Button>
        {back}
      </div>
    );
  const v = preview.data;
  async function place() {
    if (usePendingCart.getState().cart || preview.isFetching || busy) return;
    work(true);
    try {
      const r = await api<{
        order?: Order;
        requires_second_confirmation?: boolean;
      }>("orders", {
        coupon,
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
    <div className="stack checkoutReview">
      <div className="deliveryChoice">
        <div className="between">
          <b>Deliver to</b>
          {!cart.group && (
            <button
              className="link"
              disabled={busy}
              onClick={() => show("Saved addresses")}
            >
              Manage addresses
            </button>
          )}
        </div>
        <p>{v.cart.address}</p>
        {!cart.group &&
          addresses &&
          Object.entries(addresses).map(
            ([name, d]) =>
              d &&
              v.cart.address.endsWith(", " + d.city) &&
              v.cart.address !== d.address + ", " + d.city && (
                <button
                  className="link"
                  key={name}
                  disabled={busy}
                  onClick={async () => {
                    work(true);
                    try {
                      await saveProfile(qc, { destination: d });
                      again(false);
                    } catch (e) {
                      fail(e);
                    } finally {
                      work(false);
                    }
                  }}
                >
                  Set {name} as default · {d.address}
                </button>
              ),
          )}
      </div>
      <label>
        Demo offer
        <select
          disabled={busy || second}
          value={coupon ?? ""}
          onChange={(e) => choose(e.target.value || undefined)}
        >
          <option value="">No offer</option>
          {offers.map((o) => (
            <option
              key={o.code}
              disabled={cart.total < o.minimum}
              value={o.code}
            >
              {o.code} · {o.label} on {price(o.minimum)}+
            </option>
          ))}
        </select>
      </label>
      <ReceiptView cart={v.cart} />
      <Budget cart={v.cart} />
      <p>Simulated delivery. No payment will be taken.</p>
      {v.cart.total > v.cart.budget && (
        <b>This exceeds your default budget of {price(v.cart.budget)}.</b>
      )}
      {second && (
        <p role="alert">
          The subtotal exceeds ₹2,000. Confirm once more to continue.
        </p>
      )}
      <Button disabled={busy || preview.isFetching} onClick={place}>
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
