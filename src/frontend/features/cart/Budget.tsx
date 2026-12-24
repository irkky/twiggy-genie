import type { Cart } from "@/shared/types/cart";
import { price } from "@/frontend/utils/currency";
export function Budget({ cart: { total, budget } }: { cart: Cart }) {
  const left = budget - total;
  return (
    <div className="budgetMeter" data-over={left < 0}>
      <div className="between">
        <span>Budget {price(budget)}</span>
        <b>
          {price(Math.abs(left))} {left < 0 ? "over" : "left"}
        </b>
      </div>
      <progress
        aria-label="Budget used"
        max={budget}
        value={Math.min(total, budget)}
      />
    </div>
  );
}
