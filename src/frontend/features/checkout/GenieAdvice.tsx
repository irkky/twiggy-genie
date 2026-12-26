import type { Cart } from "@/shared/types/cart";
import type { Food } from "@/shared/types/food";
import type { Profile } from "@/shared/types/profile";
import { Mark } from "@/frontend/components/illustrations/BrandMark";
import { price } from "@/frontend/utils/currency";
import { useShop } from "@/frontend/hooks/useShop";
import { Photo } from "../catalogue/Food";
import { checkoutAdvice } from "./advice";

export function GenieAdvice({
  cart,
  menu,
  profile,
  disabled,
  choose,
}: {
  cart: Cart;
  menu: Food[];
  profile: Profile;
  disabled: boolean;
  choose: (code: string) => void;
}) {
  const { add, swap: replace } = useShop();
  const { best, extra, swap, conflict } = checkoutAdvice(cart, menu, profile);
  const savings = (best?.discount ?? 0) - (cart.offer?.discount ?? 0);
  const left = cart.budget - cart.total + savings;
  return (
    <section className="genieAdvice">
      <h3>
        <Mark /> Genie’s tips
      </h3>
      {conflict ? (
        <p role="alert">
          Check {conflict.name}. It’s closed or conflicts with your food
          preferences.
        </p>
      ) : (
        <>
          {savings > 0 && best ? (
            <div className="offerTip">
              <p>
                <strong>
                  Save {price(savings)}
                  {cart.offer ? " more" : ""} with {best.code}
                </strong>
                <small>
                  Pay {price(cart.total - savings)} · {price(Math.abs(left))}{" "}
                  {left < 0 ? "over budget" : "left in your budget"}
                </small>
              </p>
              <button
                className="tiny"
                disabled={disabled}
                onClick={() => choose(best.code)}
              >
                Apply offer
              </button>
            </div>
          ) : (
            <p>
              {cart.offer
                ? "You’ve got the best offer for this basket."
                : "No offers apply to this subtotal."}
            </p>
          )}
          {swap && (
            <div className="suggestedChange">
              <Photo d={swap.dish} thumbnail />
              <div>
                <b>Save {price(swap.saving)} on a swap</b>
                <small>
                  Replace {swap.line.quantity} × {swap.line.name} with{" "}
                  {swap.line.quantity} × {swap.dish.name}. New total{" "}
                  {price(swap.total)}
                  {swap.losesOffer ? " without " + cart.offer?.code : ""}.
                </small>
                <button
                  className="link"
                  disabled={disabled}
                  onClick={() => replace(swap.line, swap.dish)}
                >
                  Swap dish
                </button>
              </div>
            </div>
          )}
          {extra && (
            <div className="suggestedChange">
              <Photo d={extra.dish} thumbnail />
              <div>
                <b>Pair it with {extra.dish.name}</b>
                <small>
                  New total {price(extra.total)}.
                  {extra.unlock &&
                    " Apply " +
                      extra.unlock.code +
                      " after adding to pay " +
                      price(extra.unlock.subtotal - extra.unlock.discount) +
                      "."}
                </small>
                <button
                  className="link"
                  disabled={disabled}
                  onClick={() => add(extra.dish, cart)}
                >
                  Add for {price(extra.dish.price)}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
