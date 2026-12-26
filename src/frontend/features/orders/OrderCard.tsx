"use client";
import { methodLabels } from "@/shared/schemas/order";
import { Receipt } from "@phosphor-icons/react/dist/csr/Receipt";
import type { Order } from "@/shared/types/order";
import { stages } from "@/shared/constants/order";
import { Tracking } from "./Tracking";
import { OrderFeedback } from "./OrderFeedback";
import { price } from "@/frontend/utils/currency";
import { Sparkle } from "@phosphor-icons/react/dist/csr/Sparkle";
import { show, go, set } from "@/frontend/store/ui-store";
import { Button } from "@/frontend/components/ui/Button";
import { useShop } from "@/frontend/hooks/useShop";
import { ReceiptView } from "@/frontend/features/checkout/ReceiptView";
export function OrderCard({ o }: { o: Order }) {
  const { update, busy } = useShop();
  const done = ["DELIVERED", "CANCELLED"].includes(o.status);
  return (
    <article className="stack order">
      <div className="between">
        <b>
          <Receipt /> #{o.order_id.slice(0, 8)}
        </b>
        <small>{new Date(o.created).toLocaleString("en-IN")}</small>
      </div>
      <Tracking o={o} />
      <details className="orderDetails">
        <summary>
          <strong>
            {o.summary.items[0]?.restaurant} · {price(o.summary.total)}
          </strong>{" "}
          <small>Order details</small>
        </summary>
        <ReceiptView cart={o.summary} />
        {o.checkout && <OrderNotes checkout={o.checkout} />}
      </details>
      {o.status === "DELIVERED" && <OrderFeedback key={o.order_id} o={o} />}
      <button
        className="link askOrder"
        onClick={() => {
          set({ prefill: "Track order #" + o.order_id });
          go("Genie");
        }}
      >
        <Sparkle weight="fill" /> Ask Genie about this order
      </button>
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
          <Button
            disabled={busy}
            onClick={() =>
              update("reorder", { order_id: o.order_id }, () =>
                show("Your cart"),
              )
            }
          >
            Reorder
          </Button>
        )}
        <Button variant="ghost" asChild>
          <a
            download={"order-" + o.order_id + ".json"}
            href={
              "data:application/json," +
              encodeURIComponent(JSON.stringify(o, null, 2))
            }
          >
            Download receipt
          </a>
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
