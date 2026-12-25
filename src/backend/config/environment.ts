import { z } from "zod";
const positive = z.coerce.number().int().positive();
export const config = {
  database: process.env.DATABASE_URL,
  poolSize: positive.max(50).default(6).parse(process.env.DB_POOL_SIZE),
  routing: z
    .enum(["llm_first", "hybrid", "local"])
    .default(process.env.VERCEL_ENV === "production" ? "hybrid" : "llm_first")
    .parse(process.env.GROQ_ROUTING),
  groqModel: z
    .string()
    .min(1)
    .default("openai/gpt-oss-120b")
    .parse(process.env.GROQ_MODEL),
  modelTimeout: positive
    .max(30000)
    .default(9000)
    .parse(process.env.MODEL_TIMEOUT_MS),
};
