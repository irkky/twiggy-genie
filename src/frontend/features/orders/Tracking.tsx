import { useState, useEffect } from "react";
import { Moped } from "@phosphor-icons/react/dist/csr/Moped";
import { CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { Check } from "@phosphor-icons/react/dist/csr/Check";
import type { Order } from "@/shared/types/order";
import { deliverySeconds, stages } from "@/shared/constants/order";

function Countdown({ created }: { created: string }) {
  const [remaining, tick] = useState<number>();
  useEffect(() => {
    const end = Date.parse(created) + deliverySeconds * 1000;
    function refresh() {
      tick(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    }
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => clearInterval(timer);
  }, [created]);
  return (
    <div className="deliveryClock">
      <div>
        <small>Simulated arrival</small>
        <b role="timer">
          {remaining === undefined
            ? "…"
            : remaining
              ? Math.floor(remaining / 60) +
                ":" +
                String(remaining % 60).padStart(2, "0")
              : "Updating…"}
        </b>
      </div>
      <div className="deliveryRoad" aria-hidden>
        <Moped
          size={44}
          weight="duotone"
          style={{
            left:
              Math.min(
                100,
                Math.max(
                  0,
                  (1 - (remaining ?? deliverySeconds) / deliverySeconds) * 100,
                ),
              ) + "%",
          }}
        />
      </div>
    </div>
  );
}
export function Tracking({ o }: { o: Order }) {
  const current = stages.indexOf(o.status);
  return (
    <>
      <div className="orderStatus">
        {(current === 0 || current === 4) && (
          <CheckCircle weight="fill" size={30} aria-hidden />
        )}
        <h3 aria-live="polite">{o.status.replaceAll("_", " ")}</h3>
      </div>
      {current < 4 && <Countdown created={o.created} />}
      {current < 5 && (
        <ol className="deliverySteps" aria-label="Delivery progress">
          {["Placed", "Accepted", "Cooking", "On the way", "Delivered"].map(
            (label, i) => (
              <li
                key={label}
                aria-current={current === i ? "step" : undefined}
                className={i <= current ? "reached" : ""}
              >
                <span>
                  {i <= current && <Check weight="bold" aria-hidden />}
                </span>
                {label}
              </li>
            ),
          )}
        </ol>
      )}
    </>
  );
}
