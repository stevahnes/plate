import "server-only";
import { createOpenAI } from "@ai-sdk/openai";

/**
 * Central OpenAI provider + model selection.
 *
 * Defaults to `gpt-5.4-mini` (the latest cost-effective vision "mini"). The
 * model id is configurable via OPENAI_MODEL so the app can be pointed at any
 * available vision model without code changes — e.g. `gpt-5.5` for the flagship.
 */
export const openaiProvider = createOpenAI({
  apiKey: process.env.OPENAI_API_KEY ?? "",
});

export const MODEL_ID = process.env.OPENAI_MODEL ?? "gpt-5.4-mini";

export const mealModel = openaiProvider(MODEL_ID);

export function isAIConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}
