import { config } from "../../config/environment";
import {
  ProviderFailure,
  type FailureCode,
} from "../../application/nlu/contract";

function classify(error: unknown, signal: AbortSignal): FailureCode {
  const e = error as {
    statusCode?: number;
    name?: string;
    message?: string;
    isRetryable?: boolean;
    cause?: { code?: string };
    data?: { error?: { code?: string } };
  };
  if (signal.aborted || e?.name === "TimeoutError" || e?.name === "AbortError")
    return "timeout";
  if (e?.statusCode === 429) return "rate limited";
  if (e?.statusCode === 401 || e?.statusCode === 403) return "authentication";
  if (e?.statusCode === 404) return "model unavailable";
  if (
    e?.statusCode === 422 ||
    e?.data?.error?.code === "tool_use_failed" ||
    // The SDK can strip Groq's tool_use_failed code from a 400 response.
    (e?.statusCode === 400 &&
      /tool choice is required|failed to call a function|tool call validation failed/i.test(
        e.message ?? "",
      )) ||
    /ToolInput|ToolCall|NoOutput|NoObject|TypeValidation|ZodError|InvalidResponse|JSONParse/.test(
      e?.name ?? "",
    )
  )
    return "invalid response";
  if (e?.statusCode === 408) return "timeout";
  if (e?.statusCode && e.statusCode >= 500) return "service unavailable";
  if (e?.statusCode) return "request rejected";
  if (e?.isRetryable || e?.cause?.code) return "network";
  return "provider unavailable";
}

// One deadline across attempts. Never retry a commerce operation or log prompts, keys or error bodies.
export async function groqRequest<T>(
  stage: "interpret" | "reply",
  run: (signal: AbortSignal, attempt: number) => Promise<T>,
  timeout = config.modelTimeout,
  budget?: ModelBudget,
): Promise<T> {
  const deadline = Math.min(Date.now() + timeout, budget?.deadline ?? Infinity);
  const signal = AbortSignal.timeout(Math.max(0, deadline - Date.now()));
  for (let attempt = 1; ; attempt++) {
    try {
      if (Date.now() >= deadline)
        throw new DOMException("Deadline", "TimeoutError");
      signal.throwIfAborted();
      budget?.attempt(stage);
      return await run(signal, attempt);
    } catch (error) {
      const code = classify(error, signal);
      const retryAfter = (error as { responseHeaders?: Record<string, string> })
        ?.responseHeaders?.["retry-after"];
      const wait =
        retryAfter != null
          ? /^\d+(?:\.\d+)?$/.test(retryAfter)
            ? Number(retryAfter) * 1000
            : Date.parse(retryAfter) - Date.now()
          : 180;
      const transient =
        (stage === "interpret" && code === "invalid response") ||
        code === "network" ||
        code === "service unavailable" ||
        (code === "rate limited" && !!retryAfter);
      if (
        attempt === 1 &&
        !budget?.retried &&
        transient &&
        wait >= 0 &&
        wait <= 1000 &&
        Date.now() + wait + 400 < deadline
      ) {
        if (budget) budget.retried = true;
        await new Promise((resolve) => setTimeout(resolve, wait));
        continue;
      }
      console.warn(JSON.stringify({ event: "groq." + stage, code, attempt }));
      throw new ProviderFailure(code);
    }
  }
}
export const options = config.groqModel.startsWith("openai/gpt-oss-")
  ? { groq: { reasoningEffort: "low" as const } }
  : undefined;

// Both stages share the same wall-clock limit and one transport retry.
export type ModelBudget = {
  deadline: number;
  retried: boolean;
  attempt: (stage: "interpret" | "reply") => void;
};
