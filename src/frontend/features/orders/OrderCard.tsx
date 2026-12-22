"use client";
import { Receipt } from "@phosphor-icons/react/dist/csr/Receipt";
import type { Order } from "@/shared/types/order";
import { stages } from "@/shared/constants/order";
import { show } from "@/frontend/store/ui-store";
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
      <h3 aria-live="polite">{o.status.replaceAll("_", " ")}</h3>
      {o.status !== "CANCELLED" && (
        <div className="progress">
          {stages.slice(0, 5).map((x, i) => (
            <i
              title={x}
              key={x}
              className={i <= stages.indexOf(o.status) ? "on" : ""}
            />
          ))}
        </div>
      )}
      <ReceiptView cart={o.summary} />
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
