import { expect, it, vi } from "vitest";
import { execute } from "../../src/backend/application/commerce/execute";
const client = vi.hoisted(() => ({ query: vi.fn(), release: vi.fn() }));
vi.mock("pg", () => ({
  Pool: class {
    async connect() {
      return client;
    }
  },
}));
vi.mock("../../src/backend/application/commerce/commerce-service", () => ({
  run: async () => ({ cart: { total: -1 } }),
}));
it("rejects unexpected identity fields before opening a transaction", async () => {
  await expect(
    execute("owner", "view_cart", { uid: "other" }),
  ).rejects.toThrow();
  expect(client.query).not.toHaveBeenCalled();
});
it("rolls back malformed commerce output before releasing the connection", async () => {
  await expect(execute("owner", "view_cart", {})).rejects.toThrow(
    "Invalid commerce output",
  );
  expect(client.query.mock.calls).toEqual([["BEGIN"], ["ROLLBACK"]]);
  expect(client.release).toHaveBeenCalledOnce();
});
