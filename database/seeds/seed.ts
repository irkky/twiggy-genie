import restaurants from "../../data/original/restaurants.json";
import dishes from "../../data/original/dishes.json";
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { pool, db } from "../../src/backend/infrastructure/database/connection";
import { strict as assert } from "node:assert";
async function main() {
  assert(process.env.DATABASE_URL);
  assert.equal(new Set(restaurants.map((x) => x.id)).size, 120);
  assert.equal(new Set(dishes.map((x) => x.id)).size, 3000);
  for (const r of restaurants)
    assert.equal(dishes.filter((d) => d.restaurant_id === r.id).length, 25);
  await db.transaction(async (tx) => {
    await tx.execute(
      sql.raw(readFileSync("database/migrations/0001.sql", "utf8")),
    );
    await tx.execute(
      sql`INSERT INTO restaurants SELECT x->>'id',x FROM jsonb_array_elements(${JSON.stringify(restaurants)}::jsonb) x ON CONFLICT(id) DO UPDATE SET record=EXCLUDED.record`,
    );
    await tx.execute(
      sql`INSERT INTO dishes SELECT x->>'id', x->>'restaurant_id',x FROM jsonb_array_elements(${JSON.stringify(dishes)}::jsonb) x ON CONFLICT(id) DO UPDATE SET record=EXCLUDED.record, restaurant_id=EXCLUDED.restaurant_id`,
    );
  });
  console.log("Seeded 120 restaurants and 3,000 dishes");
}
main().finally(() => pool.end());
