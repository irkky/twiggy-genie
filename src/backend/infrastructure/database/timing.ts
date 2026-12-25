import { AsyncLocalStorage } from "node:async_hooks";

type Stage = "pool" | "db" | "auth";
const requests = new AsyncLocalStorage<Partial<Record<Stage, number>>>();

export async function measure<T>(stage: Stage, work: () => Promise<T>) {
  const values = requests.getStore();
  if (!values) return work();
  const start = performance.now();
  try {
    return await work();
  } finally {
    values[stage] = (values[stage] ?? 0) + performance.now() - start;
  }
}

// Expose durations only. No user data, query strings or SQL.
export function timedResponse(work: () => Promise<Response>) {
  const start = performance.now();
  const values: Partial<Record<Stage, number>> = {};
  return requests.run(values, async () => {
    const response = await work();
    const metrics = { app: performance.now() - start, ...values };
    response.headers.set(
      "Server-Timing",
      Object.entries(metrics)
        .map(([key, ms]) => key + ";dur=" + ms.toFixed(2))
        .join(", "),
    );
    const region = process.env.VERCEL_REGION;
    if (region && /^[a-z0-9-]+$/.test(region))
      response.headers.append("Server-Timing", 'region;desc="' + region + '"');
    return response;
  });
}
