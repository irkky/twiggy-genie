import { execute } from "../../application/commerce/execute";
import { report } from "../../logging/logger";
export async function orderEvents(req: Request, uid: string, id: string) {
  const first = await execute(uid, "track_order", { order_id: id });
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      async start(ctrl) {
        try {
          let last = "";
          for (let i = 0; i < 25 && !req.signal.aborted; i++) {
            const { order } =
              i === 0
                ? first
                : await execute(uid, "track_order", {
                    order_id: id,
                  });
            if (order.status !== last)
              ctrl.enqueue(
                enc.encode("data: " + JSON.stringify(order) + "\n\n"),
              );
            last = order.status;
            if (["CANCELLED", "DELIVERED"].includes(last)) break;
            await new Promise((r) => setTimeout(r, 2000));
          }
        } catch (e) {
          if (!req.signal.aborted) report("order.stream", e);
        } finally {
          if (!req.signal.aborted) ctrl.close();
        }
      },
    }),
    {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
      },
    },
  );
}
