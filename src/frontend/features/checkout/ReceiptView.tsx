"use client";
import type { Cart } from "@/shared/types/cart";
import { price } from "@/frontend/utils/currency";
export function ReceiptView({ cart }: { cart: Cart }) {
  return (
    <div className="bill">
      <strong>{cart.items[0]?.restaurant}</strong>
      {cart.items.map((d) => (
        <p className="between" key={d.id + d.member}>
          <span>
            {d.quantity} × {d.name}
            {cart.group ? " · " + d.by : ""}
          </span>
          <b>{price(d.price * d.quantity)}</b>
        </p>
      ))}
      <p className="between">
        <b>Total</b>
        <b>{price(cart.total)}</b>
      </p>
      <small>
        {cart.address} · {cart.eta} min
      </small>
    </div>
  );
}
