import { z } from "zod";
import { withClient } from "../../infrastructure/database/transaction";
import { pool } from "../../infrastructure/database/connection";
import { check } from "../../domain/problem";

export async function conversations(uid: string, query: string) {
  const search = z.string().trim().max(100).parse(query);
  const { rows } = await withClient((c) =>
    c.query(
      `select id,title,updated,coalesce(state->'pinned'='true'::jsonb,false) as pinned
 from conversations c where uid=$1 and
 ($2='' or strpos(lower(title),lower($2))>0 or exists(
 select 1 from messages m where m.cid=c.id and strpos(lower(m.body->>'text'),lower($2))>0))
 order by pinned desc,updated desc limit 50`,
      [uid, search],
    ),
  );
  return rows;
}
const edit = z.union([
  z.strictObject({ title: z.string().trim().min(1).max(80) }),
  z.strictObject({ pinned: z.boolean() }),
  z.strictObject({
    revision: z.number().int().positive(),
    feedback: z.enum(["up", "down"]).nullable(),
  }),
]);
export async function editConversation(
  uid: string,
  cid: string,
  input: unknown,
) {
  const change = edit.parse(input);
  const result =
    "revision" in change
      ? await pool.query(
          `update messages m set body=case when $4::text is null then body-'feedback'
 else body||jsonb_build_object('feedback',$4::text) end
 from conversations c where c.id=$1 and c.uid=$2 and m.cid=c.id
 and m.body->>'role'='assistant' and m.body->>'revision'=$3`,
          [cid, uid, String(change.revision), change.feedback],
        )
      : "title" in change
        ? await pool.query(
            "update conversations set title=$3 where id=$1 and uid=$2",
            [cid, uid, change.title],
          )
        : await pool.query(
            "update conversations set state=jsonb_set(state,'{pinned}',to_jsonb($3::boolean)) where id=$1 and uid=$2",
            [cid, uid, change.pinned],
          );
  check(result.rowCount, "Conversation or reply unavailable.", 404);
  return { ok: true };
}
