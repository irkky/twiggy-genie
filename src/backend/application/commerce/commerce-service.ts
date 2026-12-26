import type { PoolClient } from "pg";
import { check } from "../../domain/problem";
import type { Cart } from "../../../shared/types/cart";
import type { Filters } from "../../../shared/types/food";
import { hash } from "../../infrastructure/security/digest";
import { catalogueContext, context } from "../cart/cart-session";
import { search } from "../../domain/catalogue/search";
import { checkout, asOrder } from "../checkout/checkout-service";
import type { Tool } from "../../../shared/contracts/mcp-tools";
type Params = Filters & {
  dish_id?: string;
  quantity?: number;
  replace_with?: string;
  member?: string;
  order_id?: string;
  coupon?: string;
  checkout?: import("../../../shared/schemas/order").DemoCheckout;
  confirmation_id?: string;
  accept_budget?: boolean;
  confirm_high_value?: boolean;
};
export async function run(
  c: PoolClient,
  uid: string,
  tool: Tool,
  a: Params = {},
  key?: string,
) {
  if (
    !key ||
    ![
      "add_to_cart",
      "remove_from_cart",
      "update_cart_item",
      "replace_cart_item",
      "clear_cart",
      "reorder",
    ].includes(tool)
  )
    return dispatch(c, uid, tool, a);
  const fingerprint = hash(JSON.stringify([tool, a]));
  const inserted = await c.query(
    "insert into cart_requests(uid,key,fingerprint) values($1,$2,$3) on conflict do nothing",
    [uid, key, fingerprint],
  );
  if (!inserted.rowCount) {
    const {
      rows: [prior],
    } = await c.query<{ fingerprint: string }>(
      "select fingerprint from cart_requests where uid=$1 and key=$2",
      [uid, key],
    );
    check(
      prior.fingerprint === fingerprint,
      "Idempotency key already used for a different request.",
      409,
    );
    return dispatch(c, uid, "view_cart", {});
  }
  return dispatch(c, uid, tool, a);
}
async function dispatch(c: PoolClient, uid: string, tool: Tool, a: Params) {
  if (["track_order", "cancel_order", "get_order_history"].includes(tool)) {
    const { rows } = await c.query(
      "select * from orders where uid=$1 and ($2::uuid is null or id=$2) order by created desc limit 50" +
        (tool === "cancel_order" ? " for update" : ""),
      [uid, a.order_id || null],
    );
    if (tool === "get_order_history") return { orders: rows.map(asOrder) };
    check(rows.length, "Order not found.", 404);
    const order = asOrder(rows[0]);
    if (tool === "cancel_order") {
      check(
        ["PLACED", "ACCEPTED"].includes(order.status),
        "This order cannot be cancelled anymore.",
      );
      await c.query("update orders set cancelled=true where id=$1 and uid=$2", [
        a.order_id,
        uid,
      ]);
      order.status = "CANCELLED";
    }
    return { order };
  }
  if (
    ["search_restaurants", "get_recommendations", "get_menu"].includes(tool)
  ) {
    const { p, foods, rests, eligible } = await catalogueContext(c, uid);
    const menu = tool === "get_menu";
    if (menu)
      check(
        a.restaurant_id && rests.has(a.restaurant_id),
        "Restaurant not found in your city.",
        404,
      );
    const all = search(
      foods.filter(eligible),
      { ...a, open_only: menu ? false : a.open_only },
      p,
    );
    const ids = new Set(all.map((x) => x.restaurant_id));
    if (menu) ids.add(a.restaurant_id!);
    const restaurants = Array.from(ids)
      .map((id) => rests.get(id)!)
      .filter((r) => r.rating >= (a.min_rating ?? 0));
    const visible = new Set(restaurants.map((r) => r.id));
    const dishes = all
      .filter((x) => visible.has(x.restaurant_id))
      .slice(0, a.limit ?? (menu ? 25 : 40));
    return { restaurants, dishes };
  }
  const session = await context(
    c,
    uid,
    tool === "reorder" ? "city" : "cart",
    a.replace_with ?? a.dish_id,
  );
  const { owner, row, host, group, eligible, view, find, finishEdit } = session;
  if (tool === "view_cart") return { cart: await view() };
  if (tool === "preview_order" || tool === "place_order") {
    return checkout(c, session, tool, a);
  }
  check(!group || !row.locked, "This group is locked.");
  const member = a.member ?? uid;
  check(
    member === uid || (host && tool === "remove_from_cart"),
    "You can only edit your own dishes.",
    403,
  );
  if (tool === "reorder") {
    check(!group, "Reordering requires your personal cart.");
    check(!(await view()).items.length, "Clear your cart before reordering.");
    const {
      rows: [past],
    } = await c.query("select summary from orders where uid=$1 and id=$2", [
      uid,
      a.order_id,
    ]);
    check(past, "Order not found.", 404);
    const totals = new Map<string, number>();
    for (const item of (past.summary as Cart).items)
      totals.set(item.id, (totals.get(item.id) ?? 0) + item.quantity);
    for (const [id, qty] of totals) {
      const d = find(id);
      check(
        d.open && eligible(d) && qty <= 99,
        "A previous item is no longer available under your preferences.",
      );
      await c.query(
        "insert into items(owner,uid,dish,qty) values($1,$1,$2,$3)",
        [uid, id, qty],
      );
    }
  } else if (tool === "clear_cart") {
    await c.query("delete from items where owner=$1 and ($2 or uid=$3)", [
      owner,
      host,
      uid,
    ]);
  } else {
    const before = await view();
    const old = before.items.find(
      (x) => x.id === a.dish_id && x.member === member,
    );
    if (tool !== "add_to_cart") check(old, "Cart item not found.");
    if (tool === "remove_from_cart" || tool === "replace_cart_item") {
      await c.query("delete from items where owner=$1 and uid=$2 and dish=$3", [
        owner,
        member,
        a.dish_id,
      ]);
    }
    if (tool !== "remove_from_cart") {
      const d = find(
        (tool === "replace_cart_item" ? a.replace_with : a.dish_id)!,
      );
      check(d.open, "This restaurant is closed.");
      check(eligible(d), "This dish conflicts with a diet or listed allergy.");
      check(
        !before.items.some(
          (x) =>
            x.restaurant_id !== d.restaurant_id &&
            !(x === old && tool === "replace_cart_item"),
        ),
        "One restaurant per cart. Clear the current cart before switching.",
      );
      const qty = a.quantity ?? old?.quantity ?? 1;
      const count = tool === "add_to_cart" ? (a.quantity ?? 1) : qty;
      const existing = before.items.find(
        (x) => x.id === d.id && x.member === uid,
      );
      check(
        count +
          (tool === "add_to_cart" || existing !== old
            ? (existing?.quantity ?? 0)
            : 0) <=
          99,
        "Quantity exceeds 99.",
      );
      await c.query(
        tool === "update_cart_item"
          ? "update items set qty=$4 where owner=$1 and uid=$2 and dish=$3"
          : "insert into items(owner,uid,dish,qty) values($1,$2,$3,$4) on conflict(owner,uid,dish) do update set qty=items.qty+excluded.qty",
        [owner, uid, d.id, count],
      );
    }
  }
  return { cart: await finishEdit() };
}
