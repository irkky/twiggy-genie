import { generateText } from "ai";
import { groq } from "@ai-sdk/groq";
import type { Writer, Language } from "../../application/agent/wording";
import { config } from "../../config/environment";
import { groqRequest, options, type ModelBudget } from "./groq-request";

export function invitationRules(lang: Language) {
  const examples = {
    en: "English ONLY. How does {pick} sound today? / In the mood for {pick}?",
    hinglish:
      "Roman Hindi ONLY, no Devanagari. Aaj {pick} ho jaye? / {pick} kaisa rahega?",
    hi: "Hindi ONLY in Devanagari except the slot. आज {pick} कैसा रहेगा? / क्या आप {pick} आज़माना चाहेंगे?",
  };
  return (
    "Write ONE friendly suggestion question, 3-12 words, using the literal {pick} exactly once in place of a dish. End with ?. Only conversational words. No claims, details, food names, cooking, numbers, quotes or actions. " +
    examples[lang]
  );
}
export const writeInvitation = async (
  brief: Parameters<Writer>[0],
  send: Parameters<Writer>[1],
  budget?: ModelBudget,
) =>
  groqRequest(
    "reply",
    async (signal) => {
      const result = await generateText({
        model: groq(config.groqModel),
        providerOptions: options,
        temperature: 0.65,
        maxOutputTokens: 240,
        maxRetries: 0,
        abortSignal: signal,
        system:
          invitationRules(brief.language) +
          (brief.candidates
            ? " Candidates are verified menu data only. Suggest the first using {pick}. Never repeat their names or numbers."
            : "") +
          " Respond with the question alone. Match the tone. Vary the wording.",
        prompt: JSON.stringify(brief),
      });
      send({
        usage: {
          input: result.usage.inputTokens,
          output: result.usage.outputTokens,
        },
      });
      return result.text;
    },
    config.modelTimeout,
    budget,
  );
