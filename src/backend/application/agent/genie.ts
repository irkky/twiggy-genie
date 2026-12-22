import { hindiRequest, hindiReply } from "./hindi";
import { Pool } from "pg";
import { pool } from "../../infrastructure/database/connection";
import { connect } from "../../interfaces/mcp/client";
import { config } from "../../config/environment";
import { report } from "../../logging/logger";
import { check, Problem } from "../../domain/problem";
import type { Message } from "../../../shared/types/message";
import { respond } from "./agent";
import { interpret, type Send } from "../../infrastructure/ai/groq-interpreter";
// Do not hold a commerce pool connection while waiting for agent tool calls.
const chatLocks = new Pool({
  connectionString: config.database,
  max: 2,
  connectionTimeoutMillis: 20000,
});
export function chatStream(
  uid: string,
  b: { text: string; cid?: string; fallback?: boolean; language?: "en" | "hi" },
) {
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      async start(ctrl) {
        const send: Send = (o) => {
          try {
            ctrl.enqueue(enc.encode(JSON.stringify(o) + "\n"));
          } catch {}
        };
        const trace: string[] = [];
        const m = await connect(uid, (t) => {
          trace.push(t);
          send({ tool: t });
        });
        let cid = b.cid,
          acquired = false;
        let lock: import("pg").PoolClient | undefined;
        try {
          lock = await chatLocks.connect();
          await lock.query("BEGIN");

          if (!cid)
            cid = (
              await lock.query(
                "insert into conversations(uid,title) values($1,$2) returning id",
                [uid, b.text.slice(0, 48)],
              )
            ).rows[0].id;

          const {
            rows: [thread],
          } = await lock.query(
            "select state from conversations where uid=$1 and id=$2 for update",
            [uid, cid],
          );
          check(thread, "Conversation unavailable.");
          acquired = true;
          send({ cid });
          const {
            rows: [user],
          } = await pool.query("select data from profiles where uid=$1", [uid]);
          const request = hindiRequest(b.text);
          let msg: Message;
          try {
            msg = await respond(
              request,
              user.data,
              thread.state,
              m,
              send,
              process.env.GROQ_API_KEY && !b.fallback ? interpret : undefined,
              b.language,
            );
          } catch (e) {
            if (!(e instanceof Problem)) throw e;
            thread.state.pending = undefined;
            msg = { role: "assistant", text: e.message, phase: "blocked" };
          }
          if (b.language === "hi")
            msg.text = hindiReply(msg, thread.state, request);
          msg.trace = trace;
          await lock.query(
            "insert into messages(cid,body) values($1,$2),($1,$3)",
            [cid, { role: "user", text: b.text }, msg],
          );
          await lock.query(
            "update conversations set state=$2,updated=now() where id=$1",
            [cid, thread.state],
          );
          await lock.query("COMMIT");
          lock.release();
          lock = undefined;
          for (const part of msg.text.match(/.{1,18}(\s|$)/g) ?? [msg.text]) {
            send({ delta: part });
            if (!b.fallback) await new Promise((r) => setTimeout(r, 24));
          }
          send({ message: msg });
        } catch (e) {
          await lock?.query("ROLLBACK");
          if (acquired) report("chat.turn", e);
          send({
            error:
              b.language === "hi"
                ? "अनुरोध पूरा नहीं हुआ। फिर से कोशिश करने से पहले कार्ट जाँचें।"
                : "Unable to complete the request. Check your cart before retrying.",
          });
        } finally {
          lock?.release();
          await m.close();
          try {
            ctrl.close();
          } catch {}
        }
      },
    }),
    {
      headers: {
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "no-store, no-transform",
      },
    },
  );
}
