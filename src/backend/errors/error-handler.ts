import { z } from "zod";
import { Problem, check } from "../domain/problem";
import { report } from "../logging/logger";
export function failure(error: unknown, event: string) {
  if (error instanceof Problem) return error;
  if (error instanceof z.ZodError)
    return new Problem(
      error.issues.map((i) => i.path.join(".") + " " + i.message).join(", "),
    );
  report(event, error);
  return new Problem("Something went wrong. Please try again.", 500);
}
export function errorResponse(e: unknown, event: string) {
  const { message, status } = failure(e, event);
  return Response.json(
    { error: message },
    { status, headers: status === 401 ? { "WWW-Authenticate": "Bearer" } : {} },
  );
}
export async function readJSON(req: Request) {
  const limit = 65536;
  check(
    Number(req.headers.get("content-length") ?? 0) < limit,
    "Request too large.",
    413,
  );
  const reader = req.body?.getReader();
  if (!reader) return {};
  let size = 0,
    raw = "";
  const decoder = new TextDecoder();
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size >= limit) {
      void reader.cancel();
      throw new Problem("Request too large.", 413);
    }
    raw += decoder.decode(value, { stream: true });
  }
  raw += decoder.decode();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new Problem("Invalid JSON.");
  }
}
