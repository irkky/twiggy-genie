"use client";
import { methodLabels } from "@/shared/schemas/order";
import { Receipt } from "@phosphor-icons/react/dist/csr/Receipt";
import type { Order } from "@/shared/types/order";
import { stages } from "@/shared/constants/order";
import { Tracking, DeliverySteps } from "./Tracking";
import { OrderFeedback } from "./OrderFeedback";
import { price } from "@/frontend/utils/currency";
import { Sparkle } from "@phosphor-icons/react/dist/csr/Sparkle";
import { go, set, fail } from "@/frontend/store/ui-store";
import { Button } from "@/frontend/components/ui/Button";
import { useShop } from "@/frontend/hooks/useShop";
import { ReceiptView } from "@/frontend/features/checkout/ReceiptView";
import { useState } from "react";
import { Photo } from "../catalogue/Food";
import { isActive } from "./orderState";

export function OrderCard({
  o,
  history = false,
}: {
  o: Order;
  history?: boolean;
}) {
  const { update, busy, reorder } = useShop();
  const [downloading, download] = useState(false);
  const done = !isActive(o);
  const compact = history && done;
  const { items } = o.summary;
  async function receipt() {
    download(true);
    try {
      const { downloadReceipt } = await import("./receipt");
      await downloadReceipt(o);
    } catch {
      fail(
        new Error(
          "Couldn't download the PDF. Try again or open Order details.",
        ),
      );
    } finally {
      download(false);
    }
  }
  return (
    <article className="stack order" data-compact={compact}>
      <div className="between">
        <b>
          <Receipt /> #{o.order_id.slice(0, 8)}
        </b>
        <small>{new Date(o.created).toLocaleString("en-IN")}</small>
      </div>
      <Tracking o={o} compact={compact} />
      {history && items.length > 0 && (
        <div className="historyFood">
          <div>
            {items.slice(0, 3).map((d) => (
              <Photo key={d.id + d.member} d={d} thumbnail />
            ))}
          </div>
          <span>
            {items
              .slice(0, 2)
              .map((d) => d.quantity + " × " + d.name)
              .join(", ")}
            {items.length > 2 && " + " + (items.length - 2) + " more"}
          </span>
        </div>
      )}
      <details className="orderDetails">
        <summary>
          <strong>
            {o.summary.items[0]?.restaurant} · {price(o.summary.total)}
          </strong>{" "}
          <small>Order details</small>
        </summary>
        <ReceiptView cart={o.summary} />
        {compact && o.status === "DELIVERED" && <DeliverySteps o={o} />}
        {o.checkout && <OrderNotes checkout={o.checkout} />}
      </details>
      {o.status === "DELIVERED" && (
        <OrderFeedback
          key={o.order_id + JSON.stringify(o.feedback)}
          o={o}
          compact={compact}
        />
      )}
      <div className="orderHelp">
        <button
          className="link askOrder"
          onClick={() => {
            set({ prefill: "Track order #" + o.order_id });
            go("Genie");
          }}
        >
          <Sparkle weight="fill" /> Ask Genie about this order
        </button>
        <GenieHelp o={o} />
      </div>
      <div className="row">
        {!done && stages.indexOf(o.status) < 2 && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              if (confirm("Cancel this order?"))
                update("cancel_order", { order_id: o.order_id });
            }}
          >
            Cancel order
          </Button>
        )}
        {done && (
          <Button disabled={busy} onClick={() => reorder(o)}>
            Reorder
          </Button>
        )}
        <Button variant="ghost" disabled={downloading} onClick={receipt}>
          {downloading ? "Preparing PDF…" : "Download receipt (PDF)"}
        </Button>
      </div>
    </article>
  );
}

export function OrderNotes({
  checkout,
}: {
  checkout: NonNullable<Order["checkout"]>;
}) {
  return (
    <div className="orderNotes">
      <p>
        <b>Demo payment</b> · {methodLabels[checkout.method]}
      </p>
      {checkout.kitchen && (
        <p>
          <b>Kitchen</b> · {checkout.kitchen}
        </p>
      )}
      {checkout.delivery && (
        <p>
          <b>Delivery</b> · {checkout.delivery}
        </p>
      )}
    </div>
  );
}

function GenieHelp({ o }: { o: Order }) {
  const [open, toggle] = useState(false);
  const live = isActive(o);
  return (
    <>
      <button
        className="link"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        {live ? "Can I cancel?" : "Will the price change?"}
      </button>
      {open && (
        <p role="status">
          <b>Genie · </b>
          {live
            ? stages.indexOf(o.status) < 2
              ? "You can cancel until preparation starts. Choose Cancel order and confirm."
              : "Preparation has started, so cancellation is closed."
            : "It can. I’ll check today’s prices and your preferences, then show the new cart total. Previous offers won’t carry over. Start with an empty personal cart."}
        </p>
      )}
    </>
  );
}
