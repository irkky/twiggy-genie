import { CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { Button } from "@/frontend/components/ui/Button";
import { go, set } from "@/frontend/store/ui-store";
import { price } from "@/frontend/utils/currency";
import type { Order } from "@/shared/types/order";
import { deliverySeconds } from "@/shared/constants/order";
import { Photo } from "../catalogue/Food";
import { OrderCard } from "./OrderCard";
import { useRef } from "react";

export function OrderSuccess({
  order,
  children,
}: {
  order: Order;
  children: React.ReactNode;
}) {
  const tracking = useRef<HTMLDivElement>(null);
  const { summary, checkout } = order;
  const count = summary.items.reduce((total, line) => total + line.quantity, 0);
  const arrival = new Date(Date.parse(order.created) + deliverySeconds * 1000);
  const done = order.status === "DELIVERED";
  return (
    <>
      <section className="successPanel">
        <div className="successArt" aria-hidden="true">
          <CheckCircle weight="fill" />
        </div>
        <div className="successInfo">
          <div className="eyebrow">
            Order #{order.order_id.slice(0, 8)} · Simulation
          </div>
          <h1>
            {done ? "Delivered" : "Order placed"}
            <span>!</span>
          </h1>
          <p>
            {checkout?.method === "cod"
              ? "Cash on delivery selected."
              : "Demo payment successful."}{" "}
            No real charge.
          </p>
          <div className="placedSummary">
            <Photo d={summary.items[0]} thumbnail />
            <div>
              <b>{summary.items[0].restaurant}</b>
              <small>
                {summary.items[0].name}
                {summary.items.length > 1 &&
                  " + " + (summary.items.length - 1) + " more"}
              </small>
              <small>
                {count} {count === 1 ? "item" : "items"} ·{" "}
                {price(summary.total)}
                {summary.offer && " · Saved " + price(summary.offer.discount)}
              </small>
              <small>
                Simulated {done ? "delivery" : "arrival"} ·{" "}
                {arrival.toLocaleTimeString("en-IN")}
              </small>
            </div>
          </div>
          <div className="row">
            <Button
              onClick={() => {
                tracking.current?.focus({ preventScroll: true });
                tracking.current?.scrollIntoView({ block: "start" });
              }}
            >
              {done ? "See delivery" : "Track order"}
            </Button>
            <button className="link" onClick={() => go("Genie")}>
              Continue chatting
            </button>
          </div>
        </div>
      </section>
      {children}
      <div ref={tracking} tabIndex={-1} className="placedTracking">
        <OrderCard o={order} />
      </div>
      <button
        className="link"
        onClick={() => {
          set({ justPlaced: undefined });
          window.scrollTo(0, 0);
        }}
      >
        View all orders
      </button>
    </>
  );
}
