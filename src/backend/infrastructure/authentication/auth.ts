import { hash } from "../security/digest";
import { betterAuth } from "better-auth";
import { randomBytes } from "node:crypto";
import { pool } from "../database/connection";
import { withClient } from "../database/transaction";
import { check } from "../../domain/problem";
import { profileSchema } from "../../../shared/schemas/profile";
import type { Profile } from "../../../shared/types/profile";
export const auth = betterAuth({
  database: pool,
  emailAndPassword: { enabled: true },
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
});
export async function issue(
  data: Profile,
  kind: "demo" | "eval",
  name = "Guest",
) {
  const token = randomBytes(32).toString("base64url");
  const id = crypto.randomUUID();
  await withClient((c) =>
    c.query(
      `with created as (
      insert into "user"(id,name,email) values($1,$2,$3) returning id
    ), profile as (
      insert into profiles(uid,data) select id,$4::jsonb from created returning uid
    ), basket as (
      insert into carts(owner) select uid from profile
    ) insert into tokens(hash,uid,kind) select $5,uid,$6 from profile`,
      [id, name, id + "@demo.invalid", data, hash(token), kind],
    ),
  );
  return token;
}
export async function identify(req: Request, mcp = false) {
  const bearer = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  const cookie = req.headers
    .get("cookie")
    ?.match(/(?:^|; *)twiggy_demo=([^;]+)/)?.[1];
  if (!mcp && !bearer) {
    const session = await auth.api.getSession({ headers: req.headers });
    if (session) {
      const uid = session.user.id;
      await pool.query(
        "insert into profiles(uid,data) values ($1,$2) on conflict do nothing",
        [uid, profileSchema.parse({ city: "Bengaluru", diet: "veg" })],
      );
      return uid;
    }
  }
  const token = bearer || (!mcp && cookie);
  check(token, "Sign in required.", 401);
  const result = await pool.query(
    "select uid from tokens where hash=$1 and kind=$2 and expires>now()",
    [hash(token), bearer ? "eval" : "demo"],
  );
  check(result.rowCount, "Invalid or expired session.", 401);
  return result.rows[0].uid as string;
}
export async function limit(req: Request, scope: string, max: number) {
  const key = hash(
    scope +
      (req.headers.get("x-real-ip") ||
        req.headers.get("x-forwarded-for") ||
        "local"),
  );
  const { rows } = await pool.query(
    "insert into limits(key) values ($1) on conflict(key) do update set hits=case when limits.expires<now() then 1 else limits.hits+1 end, expires=case when limits.expires<now() then now()+interval '1 min' else limits.expires end returning hits",
    [key],
  );
  check(rows[0].hits <= max, "Too many requests. Try again in a minute.", 429);
}
export function origin(req: Request) {
  const o = req.headers.get("origin");
  check(
    !o || o === process.env.BETTER_AUTH_URL || o === new URL(req.url).origin,
    "Invalid origin.",
    403,
  );
}
