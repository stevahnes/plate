import "server-only";
import { createOpenAI } from "@ai-sdk/openai";

/**
 * Central OpenAI provider + model selection.
 *
 * The PRD calls for `gpt-4.1-mini`. The model id is configurable via
 * OPENAI_MODEL so the app can be pointed at any available vision model
 * without code changes.
 */
export const openaiProvider = createOpenAI({
  apiKey: process.env.OPENAI_API_KEY ?? "",
});

export const MODEL_ID = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";

export const mealModel = openaiProvider(MODEL_ID);

export function isAIConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}
