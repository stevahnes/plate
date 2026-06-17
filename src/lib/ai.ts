import "server-only";
import { createOpenAI } from "@ai-sdk/openai";

/**
 * Central OpenAI provider + model selection.
 *
 * Defaults to the flagship `gpt-5.5` for stronger label OCR and reasoning. Both
 * the model id and reasoning effort are configurable via env so the app can be
 * tuned for cost vs. accuracy without code changes — e.g. set
 * `OPENAI_MODEL=gpt-5.4-mini` and `OPENAI_REASONING_EFFORT=low` to go cheaper.
 */
export const openaiProvider = createOpenAI({
  apiKey: process.env.OPENAI_API_KEY ?? "",
});

export const MODEL_ID = process.env.OPENAI_MODEL ?? "gpt-5.5";

export const mealModel = openaiProvider(MODEL_ID);

/**
 * Reasoning effort passed to the model on each call. Higher = more deliberate
 * (better at reading labels and reconciling portions) but slower/costlier.
 */
export const REASONING_EFFORT = process.env.OPENAI_REASONING_EFFORT ?? "medium";

/** Provider options shared by every meal-analysis call. */
export const mealProviderOptions = {
  openai: { reasoningEffort: REASONING_EFFORT },
} as const;

export function isAIConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}
