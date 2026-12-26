import type { PoolClient } from "pg";
import { type context, dissolve } from "../cart/cart-session";
import { hash } from "../../infrastructure/security/digest";
import { check } from "../../domain/problem";
import { stage } from "../../domain/orders/order-lifecycle";
import type { Cart } from "../../../shared/types/cart";
import type { Order } from "../../../shared/types/order";
import { quoteOffer } from "../../../shared/offers";
import { transaction } from "../../infrastructure/database/transaction";
export const HIGH_VALUE = 2000;
export function asOrder(x: {
  id: string;
  created: Date;
  cancelled: boolean;
  summary: Cart & {
    feedback?: Order["feedback"];
    checkout?: Order["checkout"];
  };
}): Order {
  const { feedback, checkout, ...summary } = x.summary;
  return {
    order_id: x.id,
    created: x.created.toISOString(),
    summary,
    ...(checkout ? { checkout } : {}),
    ...(feedback ? { feedback } : {}),
    status: stage((Date.now() - x.created.getTime()) / 1000, x.cancelled),
  };
}
export async function checkout(
  c: PoolClient,
  session: Awaited<ReturnType<typeof context>>,
  tool: "preview_order" | "place_order",
  a: {
    coupon?: string;
    checkout?: Order["checkout"];
    confirmation_id?: string;
    accept_budget?: boolean;
    confirm_high_value?: boolean;
  },
) {
  const { uid, host, group, row, hp, view, touch } = session;
  check(host, "Only the group host may check out.", 403);
  check(!group || row.locked, "Lock the group before checkout.");
  const cart = await view(true);
  check(cart.items.length, "Your cart is empty.");
  const highValue = cart.total > HIGH_VALUE;
  if (a.coupon !== undefined) {
    const offer = quoteOffer(a.coupon, cart.total);
    check(offer, "This offer isn’t available for your subtotal.");
    cart.offer = offer;
    cart.total -= offer.discount;
  }
  const snapshot = hash(JSON.stringify({ cart, hp }));
  if (tool === "preview_order") {
    const {
      rows: [v],
    } = await c.query(
      "with invalidated as (delete from confirmations where uid=$1) insert into confirmations(uid,version,snapshot) values($1,$2,$3) returning *",
      [uid, row.version, snapshot],
    );
    return {
      cart,
      confirmation_id: v.id as string,
      expires_at: v.expires.toISOString() as string,
      over_budget: cart.total > cart.budget,
      high_value: highValue,
    };
  }
  const {
    rows: [v],
  } = await c.query(
    "select * from confirmations where uid=$1 and id=$2 and expires>clock_timestamp() for update",
    [uid, a.confirmation_id],
  );
  check(
    v && v.snapshot === snapshot && v.version === row.version,
    "Preview expired or changed. Review the cart again.",
    409,
  );
  check(
    cart.total <= cart.budget || a.accept_budget,
    "Budget exceeded. Ask the user before accepting this total.",
  );
  if (highValue && (!v.challenged || !a.confirm_high_value)) {
    await c.query("update confirmations set challenged=true where id=$1", [
      v.id,
    ]);
    return {
      requires_second_confirmation: true,
      message:
        "Ask again before placing this high-value order of ₹" +
        cart.total +
        ".",
    };
  }
  const {
    rows: [created],
  } = await c.query(
    "insert into orders(uid,summary) values($1,$2) returning *",
    // Receipt metadata is non-financial and never used as a tool instruction.
    [uid, a.checkout ? { ...cart, checkout: a.checkout } : cart],
  );
  await c.query("delete from items where owner=$1", [uid]);
  if (group) await dissolve(c, uid);
  await touch();
  return { order: asOrder(created) };
}

export function rateOrder(
  uid: string,
  id: string,
  feedback: NonNullable<Order["feedback"]>,
) {
  return transaction(async (c) => {
    const {
      rows: [row],
    } = await c.query(
      "select * from orders where uid=$1 and id=$2 for update",
      [uid, id],
    );
    check(row, "Order not found.", 404);
    check(
      asOrder(row).status === "DELIVERED",
      "Only delivered orders can be rated.",
    );
    await c.query(
      "update orders set summary=jsonb_set(summary,'{feedback}',$3::jsonb) where uid=$1 and id=$2",
      [uid, id, feedback],
    );
    return { feedback };
  });
}
