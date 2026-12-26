import { stages } from "../../../shared/constants/order";
import type { Order } from "../../../shared/types/order";

export const statusNames: Record<Order["status"], string> = {
  PLACED: "Order placed",
  ACCEPTED: "Order accepted",
  PREPARING: "Preparing food",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};
export function isActive(o: Order) {
  return o.status !== "DELIVERED" && o.status !== "CANCELLED";
}

// A slower poll or a replayed stream message must never rewind tracking.
export function reconcileOrders(previous: Order[] | undefined, next: Order[]) {
  const known = new Map(previous?.map((o) => [o.order_id, o]));
  return next.map((o) => {
    const old = known.get(o.order_id);
    if (!old || old.status === o.status) return o;
    return !isActive(old) ||
      stages.indexOf(old.status) > stages.indexOf(o.status)
      ? old
      : o;
  });
}

export function filterOrders(orders: Order[], query: string, status: string) {
  const words = query.trim().toLowerCase().replace(/^#/, "").split(/\s+/);
  return orders.filter((o) => {
    if (status && status !== o.status) return false;
    const text = [
      o.order_id,
      statusNames[o.status],
      o.status.replaceAll("_", " "),
      ...o.summary.items.flatMap((d) => [d.restaurant, d.name]),
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
