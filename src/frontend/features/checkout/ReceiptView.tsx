"use client";
import type { Cart } from "@/shared/types/cart";
import { price } from "@/frontend/utils/currency";
export function ReceiptView({
  cart,
  children,
}: {
  cart: Cart;
  children?: React.ReactNode;
}) {
  return (
    <div className="bill">
      <strong>{cart.items[0]?.restaurant}</strong>
      {children ??
        cart.items.map((d) => (
          <p className="between" key={d.id + d.member}>
            <span>
              {d.quantity} × {d.name}
              <small>
                {price(d.price)} each{cart.group ? " · " + d.by : ""}
              </small>
            </span>
            <b>{price(d.price * d.quantity)}</b>
          </p>
        ))}
      {cart.offer && (
        <>
          <p className="between">
            <span>Subtotal</span>
            <b>{price(cart.offer.subtotal)}</b>
          </p>
          <p className="between savings">
            <span>{cart.offer.code}</span>
            <b>−{price(cart.offer.discount)}</b>
          </p>
        </>
      )}
      <p className="between">
        <b>Total</b>
        <b>{price(cart.total)}</b>
      </p>
      <small>
        {cart.address} · Menu ETA {cart.eta} min
      </small>
    </div>
  );
}
