"use client";
import { effect, orderSound } from "@/frontend/sound/effects";
import { useState, useContext, useRef, useEffect } from "react";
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
import { offers, quoteOffer } from "@/shared/offers";
import { Budget } from "../cart/Budget";
import { SavedContext } from "../authentication/SaveButton";

import type { Food } from "@/shared/types/food";
import type { Profile } from "@/shared/types/profile";
import { methodLabels, type DemoCheckout } from "@/shared/schemas/order";
import { useShop } from "@/frontend/hooks/useShop";
import { MapPin } from "@phosphor-icons/react/dist/csr/MapPin";
import { Photo, Quantity } from "../catalogue/Food";
import { GenieAdvice } from "./GenieAdvice";
import { Payment } from "./Payment";

type Preview = {
  expires_at: string;
  confirmation_id: string;
  cart: Cart;
  high_value: boolean;
};
export function Checkout({
  cart,
  menu,
  profile,
}: {
  cart: Cart;
  menu: Food[];
  profile: Profile;
}) {
  const qc = useQueryClient();
  const addresses = useContext(SavedContext)?.addresses;
  const { update, busy } = useShop();
  const [selected, choose] = useState<string>();
  const coupon =
    selected && quoteOffer(selected, cart.total) ? selected : undefined;
  const [method, select] = useState<DemoCheckout["method"]>("cod");
  const [kitchen, cook] = useState("");
  const [delivery, instruct] = useState("");
  const [decline, simulate] = useState(false);
  const [failedPreview, failed] = useState<string>();
  const [challenge, again] = useState<string>();
  const [status, work] = useState<"address" | "payment" | "place">();
  const [error, report] = useState("");
  const syncing = usePendingCart((s) => !!s.cart);
  const paymentArea = useRef<HTMLDivElement>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const preview = useQuery({
    enabled: !syncing && cart.items.length > 0 && status !== "address",
    queryKey: ["preview", cart.version, coupon, cart.address],
    queryFn: () => api<Preview>("orders/preview", { coupon }),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: 0,
    gcTime: 0,
  });
  const v = preview.data;
  const [expired, expire] = useState<string>();
  useEffect(() => {
    if (!v) return;
    const time = Date.parse(v.expires_at);
    if (!Number.isFinite(time)) return;
    const timer = setTimeout(
      () => expire(v.confirmation_id),
      Math.max(0, time - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [v]);
  const checked =
    !!v &&
    expired !== v.confirmation_id &&
    !syncing &&
    !preview.isFetching &&
    !preview.error &&
    status !== "address" &&
    v.cart.version === cart.version;
  const bill = checked ? v.cart : cart;
  const applied = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!coupon) {
      applied.current = undefined;
      return;
    }
    if (
      checked &&
      bill.offer?.code === coupon &&
      bill.offer.discount > 0 &&
      applied.current !== coupon
    ) {
      applied.current = coupon;
      effect("reward");
    }
  }, [checked, coupon, bill.offer]);
  const second = checked && challenge === v.confirmation_id;
  const declined = checked && failedPreview === v.confirmation_id;
  const blocked = busy || !!status || second || !checked;

  async function place() {
    if (!v || !checked || busy || status || usePendingCart.getState().cart)
      return;
    report("");
    failed(undefined);
    try {
      if (method !== "cod" && (!v.high_value || second)) {
        work("payment");
        await new Promise((resolve) => setTimeout(resolve, 650));
        if (!active.current || usePendingCart.getState().cart) return;
        if (decline) {
          effect("error");
          simulate(false);
          failed(v.confirmation_id);
          return;
        }
      }
      if (Date.parse(v.expires_at) <= Date.now()) {
        expire(v.confirmation_id);
        return;
      }
      work("place");
      const checkout: DemoCheckout = {
        method,
        kitchen: kitchen.trim() || undefined,
        delivery: delivery.trim() || undefined,
      };
      const r = await api<{
        order?: Order;
        requires_second_confirmation?: boolean;
      }>("orders", {
        coupon,
        checkout,
        confirmation_id: v.confirmation_id,
        accept_budget: true,
        confirm_high_value: second,
      });
      if (r.requires_second_confirmation) {
        again(v.confirmation_id);
        return;
      }
      const order = r.order;
      if (!order) throw Error("Check Orders before trying again.");
      orderSound(order);
      await qc.cancelQueries({ queryKey: ["orders"] });
      qc.setQueryData<Order[]>(["orders"], (old) => [
        order,
        ...(old ?? []).filter((x) => x.order_id !== order.order_id),
      ]);
      if (active.current) {
        go("Orders");
        set({ justPlaced: order.order_id, notice: "" });
      }
      await Promise.all(
        ["orders", "cart"].map((key) =>
          qc.invalidateQueries({ queryKey: [key] }),
        ),
      );
    } catch (e) {
      effect("error");
      again(undefined);
      report(
        (e instanceof Error ? e.message + " " : "") +
          "Check Orders before trying again.",
      );
      await Promise.all(
        ["orders", "cart"].map((key) =>
          qc.invalidateQueries({ queryKey: [key] }),
        ),
      );
    } finally {
      work(undefined);
    }
  }
  const back = (
    <button
      className="link"
      disabled={!!status}
      onClick={() =>
        show(window.matchMedia("(max-width: 970px)").matches ? "Your cart" : "")
      }
    >
      Back to cart
    </button>
  );
  if (!cart.items.length)
    return (
      <div className="stack">
        <p role="status">Your cart is empty.</p>
        {back}
      </div>
    );
  const over = bill.total > bill.budget;
  const allergens = [...new Set(bill.items.flatMap((d) => d.allergens))];
  return (
    <div className="stack checkoutReview">
      <section className="deliveryChoice">
        <MapPin weight="duotone" />
        <div>
          <div className="between">
            <b>Deliver to</b>
            {!cart.group && (
              <button
                className="link"
                disabled={blocked}
                onClick={() => show("Saved addresses")}
              >
                Manage addresses
              </button>
            )}
          </div>
          <p>{bill.address}</p>
          {!cart.group &&
            addresses &&
            Object.entries(addresses).map(
              ([name, d]) =>
                d &&
                d.city === profile.city &&
                bill.address !== d.address + ", " + d.city && (
                  <button
                    key={name}
                    className="link"
                    disabled={blocked}
                    onClick={async () => {
                      work("address");
                      try {
                        await saveProfile(qc, { destination: d });
                        again(undefined);
                      } catch (e) {
                        fail(e);
                      } finally {
                        work(undefined);
                      }
                    }}
                  >
                    Set {name} as default · {d.address}
                  </button>
                ),
            )}
        </div>
      </section>
      <ReceiptView cart={bill}>
        {bill.items.map((d) => (
          <div className="reviewLine" key={d.id + d.member}>
            <Photo d={d} thumbnail />
            <div>
              <b>
                {d.quantity} × {d.name}
              </b>
              <small>
                {price(d.price)} each{bill.group ? " · " + d.by : ""}
              </small>
              {d.mine && !cart.locked && !cart.group && (
                <Quantity
                  label={d.name}
                  value={d.quantity}
                  disabled={!!status || second || busy}
                  removable
                  change={(quantity) =>
                    quantity
                      ? update("update_cart_item", { dish_id: d.id, quantity })
                      : update("remove_from_cart", {
                          dish_id: d.id,
                          member: d.member,
                        })
                  }
                />
              )}
            </div>
            <b>{price(d.price * d.quantity)}</b>
          </div>
        ))}
        <details className="reviewBreakdown">
          <summary>Bill details</summary>
          {bill.items.map((d) => (
            <div className="between" key={d.id + d.member}>
              <span>
                {d.quantity} × {price(d.price)} · {d.name}
              </span>
              <b>{price(d.price * d.quantity)}</b>
            </div>
          ))}
          <div className="between">
            <span>Items before offers</span>
            <b>{price(bill.offer?.subtotal ?? bill.total)}</b>
          </div>
        </details>
      </ReceiptView>
      <Budget cart={bill} />
      <details className="reviewNotes">
        <summary>
          Cooking & delivery instructions{kitchen || delivery ? " · Added" : ""}
        </summary>
        <label>
          Kitchen note
          <textarea
            disabled={!!status || second}
            maxLength={160}
            value={kitchen}
            onChange={(e) => cook(e.target.value)}
            placeholder="Less oil, please"
          />
        </label>
        <label>
          Delivery note
          <textarea
            disabled={!!status || second}
            maxLength={160}
            value={delivery}
            onChange={(e) => instruct(e.target.value)}
            placeholder="Leave at reception"
          />
        </label>
        <small>Demo requests only. Notes don’t change allergen checks.</small>
      </details>
      <div className="reviewDiet">
        <strong>Listed allergens</strong> ·{" "}
        {allergens.map((a) => a.replaceAll("_", " ")).join(", ") ||
          "None listed"}
        . Kitchen cross-contact is unknown.
      </div>
      {checked && (
        <GenieAdvice
          cart={bill}
          menu={menu}
          profile={profile}
          choose={choose}
          disabled={blocked}
        />
      )}
      <label className="offerPicker">
        Demo offer
        <select
          disabled={!!status || second || syncing || preview.isFetching}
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
      {selected && !coupon && (
        <small role="status">{selected} doesn’t apply to this subtotal.</small>
      )}
      <div ref={paymentArea} className="paymentArea">
        <Payment
          method={method}
          select={(value) => {
            select(value);
            failed(undefined);
            simulate(false);
          }}
          decline={decline}
          simulate={simulate}
          disabled={!!status}
        />
      </div>
      <div className="reviewActions">
        {status === "address" ? (
          <p role="status">Updating address…</p>
        ) : syncing ? (
          <p role="status">Saving cart changes…</p>
        ) : preview.error || error || (!preview.isFetching && v && !checked) ? (
          <>
            <p role="alert">
              {preview.error?.message ||
                error ||
                (v && expired === v.confirmation_id
                  ? "This review expired. Refresh it to check your total."
                  : "Your cart changed. Refresh the review.")}
            </p>
            <Button
              disabled={!!status || preview.isFetching}
              onClick={async () => {
                report("");
                again(undefined);
                await qc.invalidateQueries({ queryKey: ["cart"] });
                if (active.current) void preview.refetch();
              }}
            >
              Retry review
            </Button>
            {coupon && (
              <button
                className="link"
                onClick={() => {
                  choose(undefined);
                  report("");
                }}
              >
                Remove offer
              </button>
            )}
          </>
        ) : !checked ? (
          <p role="status">Checking your order…</p>
        ) : (
          <>
            {declined && (
              <p role="alert">
                Demo payment failed. No order was placed. Retry or change the
                payment method.
              </p>
            )}
            {second ? (
              <p role="alert">
                The subtotal exceeds ₹2,000. Confirm once more to continue.
              </p>
            ) : over ? (
              <b>
                This exceeds your default budget by{" "}
                {price(bill.total - bill.budget)}.
              </b>
            ) : bill.offer ? (
              <b className="savings">
                You save {price(bill.offer.discount)} with {bill.offer.code}
              </b>
            ) : null}
          </>
        )}
        {!preview.error &&
          !error &&
          (!v ||
            checked ||
            syncing ||
            preview.isFetching ||
            status === "address") && (
            <Button disabled={!checked || busy || !!status} onClick={place}>
              {status === "payment" ? (
                <>
                  <i className="paymentSpinner" />
                  Processing demo payment…
                </>
              ) : status === "place" ? (
                "Placing order…"
              ) : !checked ? (
                "Checking total…"
              ) : (
                <>
                  {declined
                    ? "Retry payment"
                    : second
                      ? "Confirm again"
                      : over
                        ? "Approve higher total"
                        : "Yes, place order"}{" "}
                  · {price(bill.total)}
                </>
              )}
            </Button>
          )}
        <div className="between">
          {back}
          <button
            type="button"
            className="link"
            disabled={!!status}
            onClick={() => {
              paymentArea.current?.scrollIntoView({ block: "center" });
              paymentArea.current
                ?.querySelector<HTMLInputElement>("input:checked")
                ?.focus({ preventScroll: true });
            }}
          >
            Demo · {methodLabels[method]}
          </button>
        </div>
      </div>
    </div>
  );
}
