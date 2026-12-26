import { House } from "@phosphor-icons/react/dist/csr/House";
import { Storefront } from "@phosphor-icons/react/dist/csr/Storefront";
import { Moped } from "@phosphor-icons/react/dist/csr/Moped";
import { useState } from "react";
import type { Order } from "@/shared/types/order";

// Schematic streets only. No addresses or coordinates go to a map provider.
const points = [
  [47, 113],
  [118, 113],
  [154, 77],
  [234, 77],
  [276, 119],
  [328, 119],
  [370, 77],
  [370, 53],
  [429, 53],
];
const segments = points.slice(1).map(([x, y], i) => {
  const [a, b] = points[i],
    dx = x - a,
    dy = y - b;
  return { a, b, dx, dy, length: Math.hypot(dx, dy) };
});
const length = segments.reduce((sum, p) => sum + p.length, 0);
const street = points.map((p) => p.join(",")).join(" ");
function locationAt(fraction: number) {
  let distance = length * fraction;
  for (const s of segments) {
    if (distance <= s.length)
      return [
        s.a + (distance * s.dx) / s.length,
        s.b + (distance * s.dy) / s.length,
      ];
    distance -= s.length;
  }
  return points[points.length - 1];
}
export function DeliveryMap({
  order,
  progress,
}: {
  order: Order;
  progress: number;
}) {
  const [expanded, toggle] = useState(false);
  const [x, y] = locationAt(progress);
  return (
    <div className="routeMap">
      <button
        type="button"
        onClick={() => toggle(!expanded)}
        aria-expanded={expanded}
        aria-label={
          (expanded ? "Hide route −" : "View route +") +
          " · Simulated route details"
        }
      >
        <svg viewBox="0 0 476 166" aria-hidden="true">
          <rect width="476" height="166" fill="var(--mapLand)" />
          <path
            fill="var(--mapPark)"
            d="M-5 0h122L72 49H-5z M134 168l72-71 59 71z M388 80h98v85H462z"
          />
          <path
            d="M307 -10 Q260 43 308 77 T266 180"
            fill="none"
            stroke="var(--mapWater)"
            strokeWidth="22"
          />
          <g fill="none" stroke="var(--paper)" strokeWidth="7">
            <path d="M0 34H73L130 -20 M20 0V83H0 M49 0V75L124 150H146L201 94L256 149H486 M34 175L196 13H269 M158 0L236 78L320 -6 M206 0V85 M248 0V40L372 164 M322 0V95L252 166 M323 24H480 M428 -5L459 26V166 M389 46L476 133 M0 128H46V166 M183 168L273 77H392L378 91H484" />
            <path
              strokeWidth="12"
              d="M0 60H132L189 3 M120 0L206 86V166 M-10 150H103L235 18 M343 -10V85L428 170"
            />
            <polyline strokeWidth="14" points={street} />
          </g>
          <g fill="var(--mapPark)" stroke="var(--mapTree)" strokeWidth="3">
            {[
              [40, 51],
              [76, 21],
              [195, 143],
              [217, 136],
              [425, 112],
              [445, 126],
              [427, 98],
            ].map(([a, b]) => (
              <circle key={a} cx={a} cy={b} r="6" />
            ))}
          </g>
          <polyline
            points={street}
            stroke="var(--ink)"
            fill="none"
            strokeWidth="4"
            strokeDasharray="6 5"
            opacity=".64"
          />
          <polyline
            points={street}
            stroke="var(--pop)"
            fill="none"
            strokeWidth="5"
            strokeLinejoin="round"
            pathLength="1"
            strokeDasharray={progress + " 1"}
          />
          {[
            [47, 113],
            [429, 53],
          ].map(([a, b], i) => (
            <g key={a} transform={"translate(" + a + " " + b + ")"}>
              <path fill="var(--ink)" d="M0 4L-15 -13a20 20 0 1 1 30 0Z" />
              {i ? (
                <House
                  x={-11}
                  y={-38}
                  size={22}
                  color="var(--paper)"
                  weight="fill"
                />
              ) : (
                <Storefront
                  x={-11}
                  y={-38}
                  size={22}
                  color="var(--paper)"
                  weight="fill"
                />
              )}
            </g>
          ))}
          {order.status === "OUT_FOR_DELIVERY" && (
            <g
              className="mapRider"
              style={{ transform: "translate(" + x + "px," + y + "px)" }}
            >
              <circle
                r={21}
                fill="var(--paper)"
                stroke="var(--pop)"
                strokeWidth="3"
              />
              <Moped
                x={-14}
                y={-14}
                size={28}
                color="var(--ink)"
                weight="fill"
              />
            </g>
          )}
        </svg>
        <span>
          {expanded ? "Hide route" : "View route"} {expanded ? "−" : "+"}
        </span>
      </button>
      {expanded && (
        <div className="routeStops">
          <div>
            <Storefront /> {order.summary.items[0]?.restaurant}
          </div>
          <div>
            <House /> {order.summary.address}
          </div>
          <small>Illustrative route · No live GPS</small>
        </div>
      )}
    </div>
  );
}
