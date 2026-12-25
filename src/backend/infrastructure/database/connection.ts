import { config } from "../../config/environment";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
const g = globalThis as typeof globalThis & { twigPool?: Pool };
export const pool = (g.twigPool ??= new Pool({
  connectionString: config.database,
  max: config.poolSize,
  keepAlive: true,
  connectionTimeoutMillis: 8000,
}));
export const db = drizzle(pool);
