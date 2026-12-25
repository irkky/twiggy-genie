import { transaction } from "../../infrastructure/database/transaction";
import {
  tools,
  type Tool,
  type Output,
} from "../../../shared/contracts/mcp-tools";
import { run } from "./commerce-service";
export type CartGuard = (cart: Output<"view_cart">["cart"], tool: Tool) => void;
export async function execute<T extends Tool>(
  uid: string,
  name: T,
  args: unknown,
  key?: string,
  coupon?: string,
  guard?: CartGuard,
): Promise<Output<T>> {
  const [input, output] = tools[name];
  const params = input.strict().parse(args);
  return transaction(async (client) => {
    // Recheck the reviewed scope under the cart lock in the same transaction.
    if (guard && (name === "clear_cart" || name === "remove_from_cart")) {
      const before = tools.view_cart[1].parse(
        await run(client, uid, "view_cart"),
      );
      guard(before.cart, name);
    }
    const value = await run(
      client,
      uid,
      name,
      coupon === undefined ? params : { ...params, coupon },
      key,
    );
    const result = output.safeParse(value);
    if (!result.success) throw new Error("Invalid commerce output for " + name);
    return result.data as Output<T>;
  });
}
