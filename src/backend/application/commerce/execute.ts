import {
  transaction,
  withClient,
} from "../../infrastructure/database/transaction";
import {
  tools,
  type Tool,
  type Output,
} from "../../../shared/contracts/mcp-tools";
import type { DemoCheckout } from "../../../shared/schemas/order";
import { run } from "./commerce-service";
export type CartGuard = (cart: Output<"view_cart">["cart"], tool: Tool) => void;
export async function execute<T extends Tool>(
  uid: string,
  name: T,
  args: unknown,
  key?: string,
  review?: { coupon?: string; checkout?: DemoCheckout },
  guard?: CartGuard,
): Promise<Output<T>> {
  const [input, output] = tools[name];
  const params = input.strict().parse(args);
  const read = [
    "get_order_history",
    "track_order",
    "get_menu",
    "get_recommendations",
    "search_restaurants",
  ].includes(name);
  const perform = read ? withClient : transaction;
  return perform(async (client) => {
    // Recheck the reviewed scope under the cart lock in the same transaction.
    if (
      guard &&
      (name === "clear_cart" ||
        name === "remove_from_cart" ||
        name === "replace_cart_item")
    ) {
      const before = tools.view_cart[1].parse(
        await run(client, uid, "view_cart"),
      );
      guard(before.cart, name);
    }
    const value = await run(
      client,
      uid,
      name,
      review ? { ...params, ...review } : params,
      key,
    );
    const result = output.safeParse(value);
    if (!result.success) throw new Error("Invalid commerce output for " + name);
    return result.data as Output<T>;
  });
}
