import { useState } from "react";
import { Moped } from "@phosphor-icons/react/dist/csr/Moped";
import { CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { Bag } from "@phosphor-icons/react/dist/csr/Bag";
import { show, set } from "@/frontend/store/ui-store";
import type { Order } from "@/shared/types/order";
import { deliverySeconds } from "@/shared/constants/order";
import { useArrival } from "./Tracking";
import { statusNames } from "./orderState";

export function trackOrder(id: string) {
  set({ trackingId: id, sheet: "Track order" });
}

export function LiveOrders({
  orders,
  count,
}: {
  orders: Order[];
  count: number;
}) {
  const [selected, select] = useState<string>();
  const order = orders.find((o) => o.order_id === selected) ?? orders[0];
  const index = orders.indexOf(order);
  const { remaining, clock } = useArrival(order);
  return (
    <div className="liveOrders" role="region" aria-label="Live orders">
      <button className="openTrack" onClick={() => trackOrder(order.order_id)}>
        <Moped weight="duotone" aria-hidden />
        <span>
          <b>
            {statusNames[order.status]} · {clock}
          </b>
          <small>
            Demo #{order.order_id.slice(0, 6)} ·{" "}
            {order.summary.items[0]?.restaurant}
          </small>
        </span>
        <CaretRight aria-hidden />
      </button>
      {orders.length > 1 && (
        <button
          className="cycleTrack"
          aria-label="Next active order"
          onClick={() => select(orders[(index + 1) % orders.length].order_id)}
        >
          {index + 1}/{orders.length}
        </button>
      )}
      {count > 0 && (
        <button
          className="dockCart"
          aria-label="View cart"
          onClick={() => show("Your cart")}
        >
          <Bag weight="fill" /> {count}
        </button>
      )}
      <i
        aria-hidden
        style={{
          width:
            Math.max(0, 1 - (remaining ?? deliverySeconds) / deliverySeconds) *
              100 +
            "%",
        }}
      />
    </div>
  );
}
