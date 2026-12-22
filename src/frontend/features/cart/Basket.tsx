"use client";
import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { Bag as Tote } from "@phosphor-icons/react/dist/csr/Bag";
import type { Cart } from "@/shared/types/cart";
import { price } from "@/frontend/utils/currency";
import { show, go } from "@/frontend/store/ui-store";
import { Button } from "@/frontend/components/ui/Button";
import { Bag } from "@/frontend/components/illustrations/Bag";
import { useShop } from "@/frontend/hooks/useShop";
import { Photo, Quantity } from "@/frontend/features/catalogue/Food";
export function Basket({ cart }: { cart?: Cart }) {
  const { update, busy } = useShop();
  const n = cart?.items.reduce((a, d) => a + d.quantity, 0) || 0;
  return (
    <section className="basket">
      <div className="cartTitle">
        <Tote size={25} weight="bold" />
        <h2>{cart?.group ? "Group cart" : "Your cart"}</h2>
        <span>{n}</span>
      </div>
      {!cart?.items.length ? (
        <div className="empty">
          <Bag />
          <h3>Your cart is empty</h3>
          <p>Ask Genie for a suggestion or explore the menu.</p>
          <button className="link" onClick={() => go("Explore")}>
            Explore dishes <ArrowRight />
          </button>
        </div>
      ) : (
        <>
          <ul className="cartLines" aria-label="Cart items">
            {cart.items.map((d) => (
              <li className="cartItem" key={d.id + d.member}>
                <Photo d={d} thumbnail />
                <div className="cartDetails">
                  <strong>{d.name}</strong>
                  <small>{cart.group ? d.by : d.restaurant}</small>
                </div>
                <div className="between cartControls">
                  <Quantity
                    value={d.quantity}
                    disabled={busy || !d.mine || cart.locked}
                    change={(quantity) =>
                      update("update_cart_item", { quantity, dish_id: d.id })
                    }
                  />
                  <b>{price(d.quantity * d.price)}</b>
                </div>
                {(d.mine || cart.host) && (
                  <button
                    aria-label={"Remove " + d.name}
                    disabled={busy || cart.locked}
                    onClick={() =>
                      update("remove_from_cart", {
                        dish_id: d.id,
                        member: d.member,
                      })
                    }
                  >
                    <Trash />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="between summary">
            <span>Delivery estimate</span>
            <b>{cart.eta} min</b>
          </div>
          <div className="between">
            <h3>Total</h3>
            <b aria-live="polite" aria-atomic="true">
              <span className="sr-only">Cart total </span>
              {price(cart.total)}
            </b>
          </div>
          {cart.total > cart.budget && (
            <div className="warning">
              Above your {price(cart.budget)} budget
            </div>
          )}
          {cart.group && !cart.locked ? (
            <Button onClick={() => go("Group")}>Manage group</Button>
          ) : (
            cart.host && (
              <Button disabled={busy} onClick={() => show("Review order")}>
                Review order <ArrowRight />
              </Button>
            )
          )}
          {!cart.locked && (
            <button
              className="link"
              disabled={busy}
              onClick={() => {
                if (confirm("Remove all your cart items?"))
                  update("clear_cart");
              }}
            >
              Clear cart
            </button>
          )}
        </>
      )}
    </section>
  );
}
