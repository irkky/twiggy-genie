import { transaction } from "../../infrastructure/database/transaction";
import {
  tools,
  type Tool,
  type Output,
} from "../../../shared/contracts/mcp-tools";
import { run } from "./commerce-service";
export async function execute<T extends Tool>(
  uid: string,
  name: T,
  args: unknown,
  key?: string,
  coupon?: string,
): Promise<Output<T>> {
  const [input, output] = tools[name];
  const params = input.strict().parse(args);
  return transaction(async (client) => {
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
