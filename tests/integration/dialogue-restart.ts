import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import type { Message } from "../../src/shared/types/message";

// Optional manual lifecycle check. Keep the test credential only in this process.
const root = process.env.BASE_URL ?? "http://127.0.0.1:3100";
async function waitFor(ready: boolean) {
  const start = Date.now();
  while (Date.now() - start < 240000) {
    const up = await fetch(root, {
      method: "HEAD",
      signal: AbortSignal.timeout(3000),
    }).then(
      () => true,
      () => false,
    );
    if (up === ready) return;
    await delay(500);
  }
  throw Error(
    "Timed out waiting for the local server to " + (ready ? "start" : "stop"),
  );
}
async function check() {
  assert(["127.0.0.1", "localhost"].includes(new URL(root).hostname));
  const login = await fetch(root + "/api/eval/token", {
    method: "POST",
    body: JSON.stringify({ city: "Bengaluru", diet: "veg", budget: 800 }),
  });
  assert.equal(login.status, 200);
  const { token } = await login.json();
  let cid: string | undefined;
  async function chat(text: string, expectedRevision: number) {
    const r = await fetch(root + "/api/chat", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text,
        cid,
        expectedRevision,
        fallback: true,
        requestId: crypto.randomUUID(),
      }),
    });
    const events = (await r.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    cid ??= events.find((e) => e.cid)?.cid;
    const msg: Message = events.find((e) => e.message)?.message;
    assert.equal(msg?.revision, expectedRevision + 1);
    return msg;
  }
  const first = await chat("find vegetarian dinner under 500", 0);
  const ids = first.foods?.map((f) => f.id);
  assert(ids?.length);
  await chat("show my cart", 1);
  console.log("Restart the local app now. Leave PostgreSQL running.");
  await waitFor(false);
  await waitFor(true);
  const resumed = await chat("go back to finding dinner", 2);
  assert.deepEqual(
    resumed.foods?.map((f) => f.id),
    ids,
  );
  console.log("Revision and ordered search choices survived a server restart.");
}
void check();
