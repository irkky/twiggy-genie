import type { SearchControl } from "../../../shared/schemas/chat";
import {
  awaitingAction,
  prepareControl,
  searchContext,
} from "./search-controls";
import { diagnostics, processingMode, type Stage } from "./diagnostics";
import { cartKey } from "./cart-controls";
import { cartDirective } from "../nlu/cart-directive";
import { control } from "./interpretation";
import { prepareFirst } from "./llm-first";
import { conversationModel } from "../../infrastructure/ai/groq-conversation";
import type { ModelBudget } from "../../infrastructure/ai/groq-request";
import { turnMeter } from "./metrics";
import {
  eligibleForWording,
  prepareWording,
  replyLanguage,
  safeInvitation,
} from "./wording";
import { writeInvitation } from "../../infrastructure/ai/groq-reply";
import { isMemory } from "../nlu/personal";
import { cityWeather } from "../../infrastructure/weather";
import { Pool } from "pg";
import { pool } from "../../infrastructure/database/connection";
import { connect } from "../../interfaces/mcp/client";
import { config } from "../../config/environment";
import { report } from "../../logging/logger";
import { check, Problem } from "../../domain/problem";
import type { Message } from "../../../shared/types/message";
import { executePrepared } from "./agent";
import { registry } from "../nlu/registry";
import { prepareTurn, readOnlyTool } from "./turn";
import { loadState, persistable } from "./state";
import { hash } from "../../infrastructure/security/digest";

import type { Interpreter, Send } from "../nlu/contract";
import { interpret } from "../../infrastructure/ai/groq-interpreter";
// Do not hold a commerce pool connection while waiting for agent tool calls.
const chatLocks = new Pool({
  connectionString: config.database,
  max: 2,
  connectionTimeoutMillis: 20000,
});
export function chatStream(
  uid: string,
  b: {
    requestId?: string;
    expectedRevision?: number;
    searchControl?: SearchControl;
    text: string;
    cid?: string;
    fallback?: boolean;
    retry?: boolean;
    language?: "en" | "hi";
    source?: "voice" | "typed";
    uncertain?: boolean;
  },
) {
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      async start(ctrl) {
        const started = performance.now(),
          received = Date.now();
        const meter = turnMeter();
        let active: Stage = "interpret";
        const routing = b.fallback ? "local" : config.routing;
        const monitor = diagnostics(routing);
        monitor.data.source = b.source ?? "typed";
        monitor.data.uncertain = b.uncertain;
        const budget: ModelBudget = {
          deadline: Date.now() + config.modelTimeout,
          retried: false,
          attempt(stage) {
            active = stage;
            monitor.attempt(stage);
            meter.request();
          },
        };
        const send: Send = (o) => {
          meter.observe(o.usage, monitor.data[active]);
          try {
            ctrl.enqueue(enc.encode(JSON.stringify(o) + "\n"));
          } catch {}
        };
        const trace: string[] = [];
        let removalKey: string | undefined, replacementKey: string | undefined;
        const client = await connect(
          uid,
          (t) => {
            if (b.retry || b.searchControl)
              check(
                readOnlyTool(t),
                "Only read-only actions are available here.",
                409,
              );
            trace.push(t);
            send({ tool: t });
          },
          (cart, t) => {
            if (t === "replace_cart_item" && replacementKey)
              check(
                replacementKey === cartKey(cart),
                "Cart changed. Request fresh replacements.",
              );
            if (removalKey || t === "clear_cart")
              check(
                removalKey === cartKey(cart),
                "Cart changed. Review it again.",
              );
          },
        );
        const timing = (monitor.data.timing = {
          retrievalMs: 0,
          executionMs: 0,
        });
        const m: typeof client = {
          ...client,
          call: async (name, args) => {
            if (!readOnlyTool(name)) return client.call(name, args);
            const start = performance.now();
            try {
              return await client.call(name, args);
            } finally {
              timing.retrievalMs += Math.round(performance.now() - start);
            }
          },
        };
        const first = !b.fallback && routing !== "hybrid";
        let cid = b.cid,
          acquired = false;
        let lock: import("pg").PoolClient | undefined;
        try {
          // Interpret a read-only snapshot without holding a row lock or a database connection.
          const load = await pool.query(
            `select p.data-'saved' as data,c.state,c.id,
            case when $3 then (select json_agg(recent order by recent.id desc) from
              (select id,body->>'role' as role,left(body->>'text',220) as text from messages where cid=c.id order by id desc limit 8) recent)
            end as recent from profiles p left join conversations c on c.uid=p.uid and c.id=$2 where p.uid=$1`,
            [
              uid,
              cid ?? null,
              first && !!cid && !b.searchControl && !control(b.text),
            ],
          );
          const row = load.rows[0];
          check(row && (!cid || row.id), "Conversation unavailable.");
          const state = loadState(row.state, row.data.city, Date.now());
          const revision = state.tracking?.revision ?? 0;
          check(
            b.expectedRevision == null || b.expectedRevision === revision,
            "The conversation changed. Refresh before continuing.",
            409,
          );
          if (b.searchControl) {
            check(
              cid &&
                b.expectedRevision === revision &&
                !b.retry &&
                !b.uncertain &&
                b.source !== "voice",
              "Refresh your search to use these controls.",
              409,
            );
            monitor.data.interpret.outcome = "control";
          }
          if (b.retry) {
            check(
              cid && b.expectedRevision === revision && !awaitingAction(state),
              "Retry is unavailable for this turn.",
              409,
            );
            const { rows } = await pool.query(
              "select body->>'text' as text,body->>'retryable' as retryable from messages where cid=$1 order by id desc limit 2",
              [cid],
            );
            check(
              rows[0]?.retryable === "true" && rows[1]?.text === b.text,
              "Only the latest read-only request can be retried.",
              409,
            );
          }
          const enabled = !!process.env.GROQ_API_KEY && routing !== "local";
          const replies = process.env.GROQ_REPLIES !== "false";
          const provider: Interpreter | undefined =
            enabled && routing === "hybrid"
              ? (text, emit, context, segments) =>
                  monitor.time("interpret", () =>
                    interpret(
                      text,
                      emit,
                      context,
                      segments,
                      b.language,
                      budget,
                    ),
                  )
              : undefined;
          const recent = [];
          if (row.recent) {
            const rows = row.recent;
            for (let i = 0; i + 1 < rows.length; i += 2)
              if (rows[i].role === "assistant" && rows[i + 1].role === "user")
                recent.unshift({
                  request: rows[i + 1].text,
                  response: rows[i].text,
                });
          }
          const decision: Awaited<ReturnType<typeof prepareFirst>> | undefined =
            b.searchControl
              ? {
                  prepared: await prepareControl(
                    b.searchControl,
                    b.text,
                    b.language === "hi",
                    row.data,
                    state,
                    m,
                    send,
                  ),
                }
              : first || b.uncertain || state.removal || cartDirective(b.text)
                ? await prepareFirst({
                    text: b.text,
                    p: row.data,
                    state,
                    m,
                    send,
                    language: b.language,
                    uncertain: b.uncertain,
                    replies,
                    monitor,
                    model:
                      enabled && first
                        ? conversationModel(budget, send)
                        : undefined,
                    recent,
                    deadline: budget.deadline,
                  })
                : undefined;
          const prepared =
            decision?.prepared ??
            (await prepareTurn(b.text, row.data, state, m, send, provider));
          if (prepared.operation?.kind === "replace")
            replacementKey = state.replacement?.cartKey;
          if (
            prepared.operation?.kind === "clear" ||
            prepared.operation?.kind === "remove"
          ) {
            check(prepared.snapshot, "Please review your cart.");
            removalKey = cartKey(prepared.snapshot);
          }
          if (!decision)
            monitor.data.interpret.outcome = b.fallback
              ? "disabled"
              : (prepared.turn.failure ??
                (!enabled && prepared.turn.provider === "unavailable"
                  ? "no key"
                  : prepared.turn.provider));
          // Never hold a chat lock during model or weather requests.
          if (
            prepared.personal?.forWeather &&
            !isMemory(prepared.personal.kind)
          )
            prepared.personal.weather = await cityWeather(row.data.city);
          if (!replies) prepared.turn.invitation = undefined;
          const execute = async () => {
            const start = performance.now(),
              before = timing.retrievalMs;
            try {
              return await executePrepared(
                prepared,
                b.text,
                row.data,
                state,
                m,
                b.language,
                !!provider,
              );
            } finally {
              timing.executionMs = Math.max(
                0,
                Math.round(performance.now() - start) -
                  (timing.retrievalMs - before),
              );
            }
          };
          let retrieved: Message | undefined;
          // Read-only semantic turns can finish retrieval and wording outside the
          // transaction. Recheck cart, conversation and profile before saving.
          if (decision && prepared.readOnly) {
            retrieved = await execute();
            await decision.finish?.(retrieved);
          } else if (
            provider &&
            replies &&
            prepared.turn.provider === "skipped" &&
            eligibleForWording(prepared)
          ) {
            prepared.snapshot ??= (await m.call("view_cart")).cart;
            const lang = replyLanguage(b.text, b.language);
            prepared.compose = async (foods) => {
              await prepareWording(
                prepared,
                b.text,
                lang,
                (brief, emit) => {
                  return monitor.time("reply", () =>
                    writeInvitation(brief, emit, budget),
                  );
                },
                send,
                foods,
              );
              const invitation = safeInvitation(prepared.turn.invitation, lang);
              monitor.data.reply.outcome =
                prepared.turn.failure ?? (invitation ? "accepted" : "invalid");
              return invitation;
            };
            retrieved = await execute();
          }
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
            rows: [current],
          } = await lock.query(
            "select c.state,p.data-'saved' as data from conversations c join profiles p on c.uid=p.uid where c.uid=$1 and c.id=$2 for update of c",
            [uid, cid],
          );
          check(current, "Conversation unavailable.");
          if (
            (current.state?.tracking?.revision ?? 0) !== revision ||
            JSON.stringify(current.data) !== JSON.stringify(row.data)
          )
            throw new Problem(
              "The conversation or profile changed. Refresh before continuing.",
              409,
            );
          acquired = true;
          // This reservation outlives a failed chat transaction. Never replay a possibly committed MCP write.
          if (b.requestId) {
            const claim = await pool.query(
              "insert into cart_requests(uid,key,fingerprint) values($1,$2,$3) on conflict do nothing",
              [uid, "chat:" + b.requestId, hash(JSON.stringify([cid, b.text]))],
            );
            check(
              claim.rowCount,
              "This message was already submitted. Refresh to check its result.",
              409,
            );
          }
          if (prepared.snapshot) {
            const fresh = (await m.call("view_cart")).cart;
            check(
              fresh.version === prepared.snapshot.version,
              "Cart changed. Refresh before continuing.",
              409,
            );
            prepared.snapshot = fresh;
          }
          send({ cid });
          const msg = retrieved ?? (await execute());
          const saved = persistable(state);
          if (row.state?.pending && row.state.pending !== saved.pending)
            await lock.query(
              "delete from confirmations where uid=$1 and id::text=$2",
              [uid, row.state.pending],
            );
          msg.trace = trace;
          if (decision) msg.mode = processingMode(monitor.data);
          msg.at = Date.now();
          msg.revision = saved.tracking?.revision;
          if (!msg.order && !msg.preview) {
            msg.search = searchContext(saved, row.data, msg.at);
            if (
              msg.phase === "suggest" &&
              saved.suggestedId &&
              msg.foods?.some((d) => d.id === saved.suggestedId && d.open)
            )
              msg.choiceId = saved.suggestedId;
          }
          if (
            !b.searchControl &&
            !msg.preview &&
            !msg.order &&
            !awaitingAction(saved) &&
            !awaitingAction(prepared.previous) &&
            (!prepared.personal || !isMemory(prepared.personal.kind)) &&
            trace.every(readOnlyTool) &&
            prepared.turn.objectives.every(
              ({ id }) =>
                registry[id].execution === "read" ||
                ["greeting", "help", "unknown", "capability"].includes(id),
            )
          )
            msg.retryable = true;
          await lock.query(
            "insert into messages(cid,body) values($1,$2),($1,$3)",
            [
              cid,
              { role: "user", text: b.text, at: received },
              {
                ...msg,
                metrics: meter.snapshot(prepared, state, msg, monitor.data),
              },
            ],
          );
          await lock.query(
            "update conversations set state=$2,updated=now() where id=$1 and uid=$3",
            [
              cid,
              current.state?.pinned ? { ...saved, pinned: true } : saved,
              uid,
            ],
          );
          await lock.query("COMMIT");
          lock.release();
          lock = undefined;
          // Emit only committed text, without simulated typing delays.
          send({ delta: msg.text });
          const firstTextMs = Math.round(performance.now() - started);
          send({
            message: msg,
            timing: {
              ...timing,
              firstTextMs,
              totalMs: Math.round(performance.now() - started),
            },
          });
        } catch (e) {
          await lock?.query("ROLLBACK");
          if (acquired && !(e instanceof Problem)) report("chat.turn", e);
          send({
            error:
              e instanceof Problem && e.status === 409
                ? e.message
                : b.language === "hi"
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
