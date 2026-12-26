import { useState, useEffect } from "react";
import { Moped } from "@phosphor-icons/react/dist/csr/Moped";
import { CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { CookingPot } from "@phosphor-icons/react/dist/csr/CookingPot";
import { Storefront } from "@phosphor-icons/react/dist/csr/Storefront";
import { XCircle } from "@phosphor-icons/react/dist/csr/XCircle";
import { Check } from "@phosphor-icons/react/dist/csr/Check";
import type { Order } from "@/shared/types/order";
import {
  deliverySeconds,
  stages,
  stageSeconds,
} from "@/shared/constants/order";
import { DeliveryMap } from "./DeliveryMap";

const icons = [
  CheckCircle,
  Storefront,
  CookingPot,
  Moped,
  CheckCircle,
  XCircle,
];
const labels = ["Placed", "Accepted", "Cooking", "On the way", "Delivered"];
const updates = [
  "Waiting for the restaurant",
  "The restaurant accepted your order",
  "Your food is being prepared",
  "Your food is on the way",
];

export function useArrival(order: Order) {
  const [remaining, tick] = useState<number>();
  useEffect(() => {
    const end = Date.parse(order.created) + deliverySeconds * 1000;
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      const ms = Math.max(0, end - Date.now());
      tick(Math.ceil(ms / 1000));
      if (ms) timer = setTimeout(refresh, ms % 1000 || 1000);
    }
    refresh();
    return () => clearTimeout(timer);
  }, [order.created]);
  const clock =
    remaining === undefined
      ? "…"
      : remaining
        ? Math.floor(remaining / 60) +
          ":" +
          String(remaining % 60).padStart(2, "0")
        : "Updating…";
  return { remaining, clock };
}

function LiveRoute({ order, current }: { order: Order; current: number }) {
  const { remaining, clock } = useArrival(order);
  const duration = deliverySeconds - stageSeconds[3];
  const progress =
    current === 3 && remaining !== undefined
      ? Math.max(0, 1 - remaining / duration)
      : 0;
  return (
    <div className="liveRoute">
      <div className="deliveryClock">
        <div>
          <small>Simulated arrival</small>
          <strong>{updates[current]}</strong>
        </div>
        <b role="timer">{clock}</b>
      </div>
      <DeliveryMap order={order} progress={progress} />
      {current === 3 && <Partner order={order} />}
    </div>
  );
}
export function Tracking({ o, compact }: { o: Order; compact?: boolean }) {
  const current = stages.indexOf(o.status);
  const Icon = icons[current];
  return (
    <>
      <div className="orderStatus">
        <Icon key={current} weight="duotone" size={30} aria-hidden />
        <h3 aria-live="polite">{o.status.replaceAll("_", " ")}</h3>
      </div>
      {current < 4 && <LiveRoute order={o} current={current} />}
      {current < 5 && !compact && <DeliverySteps o={o} />}
    </>
  );
}

export function DeliverySteps({ o }: { o: Order }) {
  const current = stages.indexOf(o.status);
  return (
    <ol className="deliverySteps" aria-label="Delivery progress">
      {labels.map((label, i) => {
        const time = new Date(Date.parse(o.created) + stageSeconds[i] * 1000);
        return (
          <li
            key={label}
            aria-current={current === i ? "step" : undefined}
            className={i <= current ? "reached" : ""}
          >
            <span>{i <= current && <Check weight="bold" aria-hidden />}</span>
            {label}
            {i <= current && (
              <time dateTime={time.toISOString()}>
                {time.toLocaleTimeString("en-GB")}
              </time>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function Partner({ order }: { order: Order }) {
  const names = ["Asha", "Kabir", "Neha", "Arjun"];
  const index =
    Array.from(order.order_id).reduce((sum, c) => sum + c.charCodeAt(0), 0) %
    names.length;
  return (
    <div className="riderCard">
      <span aria-hidden>{names[index][0]}</span>
      <div>
        <b>{names[index]} · Scooter</b>
        <small>Simulated delivery partner</small>
      </div>
      <Moped size={30} weight="duotone" aria-hidden />
    </div>
  );
}
