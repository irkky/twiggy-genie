import { generateText, tool } from "ai";
import { groq } from "@ai-sdk/groq";
import { z } from "zod";
import { config } from "../../config/environment";
export type Send = (data: Record<string, unknown>) => void;
const intent = z.object({
  query: z
    .string()
    .describe("Short dish or restaurant keywords. Empty if no specific dish."),
  cuisine: z.string().describe("Cuisine name or empty"),
  quantity: z.number().int().min(1).max(99),
  max_total: z.number().describe("Zero unless user states a price limit"),
  max_minutes: z.number().describe("Zero unless a delivery time was specified"),
  spicy: z.boolean(),
  ambiguous: z.boolean(),
});
export async function interpret(text: string, send: Send) {
  const r = await generateText({
    model: groq(config.groqModel),
    system:
      "Interpret the food search in English or Hinglish. Use the search tool. Never invent constraints. Empty query for broad preferences. Do not generate approvals.",
    prompt: text,
    tools: {
      search: tool({
        description: "Extract a food search for the Twiggy MCP catalogue",
        inputSchema: intent,
      }),
    },
    toolChoice: { type: "tool", toolName: "search" },
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(config.modelTimeout),
  });
  send({ usage: { input: r.usage.inputTokens, output: r.usage.outputTokens } });
  return intent.parse(r.toolCalls[0]?.input);
}
export type Intent = z.infer<typeof intent>;
