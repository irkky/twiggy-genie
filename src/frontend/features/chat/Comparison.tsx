import { useState, useRef, useEffect } from "react";
import { Scales } from "@phosphor-icons/react/dist/csr/Scales";
import type { Food } from "@/shared/types/food";
import { price } from "@/frontend/utils/currency";
import { set } from "@/frontend/store/ui-store";
import { Photo } from "../catalogue/Food";
const metrics = [
  ["price", "Price", "कीमत"],
  ["eta", "Delivery", "डिलीवरी"],
  ["rating", "Rating", "रेटिंग"],
  ["spice_level", "Spice", "तीखापन"],
] as const;
type Metric = (typeof metrics)[number][0];
function format(d: Food, m: Metric, hi: boolean) {
  if (m === "price") return price(d.price);
  if (m === "eta") return d.eta + (hi ? " मिनट" : " min");
  return d[m] + "/5";
}
export function Comparison({
  foods,
  hi,
  children,
}: {
  foods: Food[];
  hi: boolean;
  children: React.ReactNode;
}) {
  const [open, toggle] = useState(false);
  const [metric, focus] = useState<Metric>("price");
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) panel.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  if (foods.length < 2) return children;
  const preferred = metric === "rating" ? Math.max : Math.min;
  const best = preferred(...foods.map((d) => d[metric]));
  const equal = foods.every((d) => d[metric] === best);
  const winner =
    metric === "rating"
      ? hi
        ? "सबसे अच्छी रेटिंग"
        : "Highest rated"
      : metric === "price"
        ? hi
          ? "सबसे कम कीमत"
          : "Lowest price"
        : metric === "eta"
          ? hi
            ? "सबसे तेज़"
            : "Shortest ETA"
          : hi
            ? "सबसे कम तीखा"
            : "Mildest";
  return (
    <div ref={panel} className="compareBlock">
      <button
        className="tiny"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <Scales />
        {open
          ? hi
            ? "तुलना छिपाएँ"
            : "Hide comparison"
          : hi
            ? "तुलना करें"
            : "Compare dishes"}
      </button>
      {!open ? (
        children
      ) : (
        <div className="comparison">
          <div className="choiceChips">
            {metrics.map(([key, en, hindi]) => (
              <button
                key={key}
                aria-pressed={metric === key}
                onClick={() => focus(key)}
              >
                {hi ? hindi : en}
              </button>
            ))}
          </div>
          <div className="compareCards">
            {foods.map((d) => (
              <button
                key={d.id}
                className="compareDish"
                onClick={() => set({ selected: d, sheet: "Dish details" })}
              >
                <Photo d={d} thumbnail />
                <b>{d.name}</b>
                <small>{d.restaurant}</small>
                <span className="compareFacts">
                  {metrics.map(([key, en, hindi]) => (
                    <span
                      key={key}
                      className={metric === key ? "highlight" : ""}
                    >
                      <span>{hi ? hindi : en}</span>
                      <b>{format(d, key, hi)}</b>
                    </span>
                  ))}
                </span>
                <span className="bestValue">
                  {d[metric] === best
                    ? equal
                      ? hi
                        ? "सभी बराबर"
                        : "All tied"
                      : winner
                    : ""}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
