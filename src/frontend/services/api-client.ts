// Retry only a transport failure on reads or an edit protected by the
// server's idempotency ledger. Never resubmit a checkout or a chat turn.
export async function request(
  url: string,
  init: RequestInit,
  timeout = 15000,
  replay = false,
) {
  const deadline = AbortSignal.timeout(timeout);
  const signal = init.signal
    ? AbortSignal.any([init.signal, deadline])
    : deadline;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetch(url, { ...init, signal });
    } catch (error) {
      if (init.signal?.aborted) throw error;
      if (deadline.aborted)
        throw Error("Request timed out. Refresh to check the latest status.");
      if (!replay || attempt || !navigator.onLine)
        throw Error(
          "Connection lost. Check your connection and refresh to see the latest status.",
        );
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}
export async function readJson<T>(res: Response): Promise<T> {
  const fallback =
    res.status === 401
      ? "Session expired. Refresh and sign in again."
      : res.status === 429
        ? "Too many requests. Wait a moment and try again."
        : "Couldn’t reach Genie. Please try again shortly.";
  let body;
  try {
    body = await res.json();
  } catch {
    throw Error(fallback);
  }
  if (!res.ok) {
    const reason = body?.error ?? body?.message;
    throw Error(
      typeof reason === "string" && reason.trim() && reason.length <= 400
        ? reason
        : fallback,
    );
  }
  return body;
}
export async function api<T>(
  path: string,
  data?: unknown,
  method = data === undefined ? "GET" : "POST",
  signal?: AbortSignal,
  editKey?: string,
): Promise<T> {
  const res = await request(
    "/api/" + path,
    {
      method,
      signal,
      ...(data === undefined
        ? {}
        : {
            headers: {
              "Content-Type": "application/json",
              ...(editKey ? { "Idempotency-Key": editKey } : {}),
            },
            body: JSON.stringify(data),
          }),
    },
    15000,
    method === "GET" || !!editKey,
  );
  return readJson<T>(res);
}
