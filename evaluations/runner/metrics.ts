import { pool } from "../../src/backend/infrastructure/database/connection";
import {
  summarize,
  type Metric,
} from "../../src/backend/application/agent/metrics";
async function main() {
  const { rows } = await pool.query<{ metric: Metric }>(
    "select body->'metrics' as metric from messages where body->'metrics'->>'v'='1' order by id desc limit 1000",
  );
  console.log(JSON.stringify(summarize(rows.map((r) => r.metric)), null, 2));
}
main().finally(() => pool.end());
