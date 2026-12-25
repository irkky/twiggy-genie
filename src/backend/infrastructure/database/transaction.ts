import type { PoolClient } from "pg";
import { pool } from "./connection";
import { measure } from "./timing";

export async function withClient<T>(fn: (c: PoolClient) => Promise<T>) {
  const c = await measure("pool", () => pool.connect());
  try {
    return await measure("db", () => fn(c));
  } finally {
    c.release();
  }
}

export function transaction<T>(fn: (c: PoolClient) => Promise<T>) {
  return withClient(async (c) => {
    await c.query("BEGIN");
    try {
      const value = await fn(c);
      await c.query("COMMIT");
      return value;
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    }
  });
}
