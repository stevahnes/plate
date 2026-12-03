import "server-only";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModelUsage } from "ai";
import { after } from "next/server";
import { appendUsage } from "./sheets";
import { toDateKey } from "./utils";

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

/**
 * Shared safety guardrail appended to every advice-giving AI prompt, so all
 * features stay within mainstream, evidence-based nutrition guidance and off
 * speculative or fringe medical claims.
 */
export const EVIDENCE_GUARDRAIL =
  "EVIDENCE & SAFETY: Base every recommendation only on mainstream, peer-reviewed, broadly " +
  "accepted nutrition science and official dietary guidelines. Do NOT give speculative, fringe, " +
  "or unproven medical advice, and never claim that a food or diet can treat, cure, or prevent a " +
  "disease (for example, do not claim a ketogenic diet treats cancer). Avoid detox, cleanse, " +
  "miracle-food, and similar unsubstantiated claims. Keep to general, well-established " +
  "healthy-eating and macro guidance — you are not a doctor. For anything involving a medical " +
  "condition, diagnosis, medication, pregnancy, or treating a disease, do not speculate: share " +
  "only well-established general information and recommend consulting a qualified healthcare " +
  "professional.";

/**
 * Per-million-token prices used to turn token counts into an estimated dollar
 * cost in the logs. Optional — set them to match the active model so the
 * `[usage]` lines show $ amounts. Reasoning tokens are billed at the output
 * rate, and they're already included in `outputTokens`. Cached input tokens
 * fall back to the regular input price when no cached price is given.
 */
function priceEnv(name: string): number | undefined {
  const raw = process.env[name];
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

interface UsageSummary {
  input: number;
  cachedInput: number;
  output: number;
  reasoning: number;
  total: number;
  /** Estimated USD cost, or 0 when pricing env vars are unset. */
  cost: number;
  /** Whether a cost could actually be computed from configured prices. */
  costed: boolean;
}

/** Normalizes the SDK usage object and applies optional pricing. */
function summarizeUsage(usage: LanguageModelUsage): UsageSummary {
  const input = usage.inputTokens ?? 0;
  const cachedInput =
    usage.inputTokenDetails?.cacheReadTokens ?? usage.cachedInputTokens ?? 0;
  const output = usage.outputTokens ?? 0;
  const reasoning =
    usage.outputTokenDetails?.reasoningTokens ?? usage.reasoningTokens ?? 0;
  const total = usage.totalTokens ?? input + output;

  const priceIn = priceEnv("OPENAI_PRICE_INPUT_PER_MTOK");
  const priceCached = priceEnv("OPENAI_PRICE_CACHED_INPUT_PER_MTOK") ?? priceIn;
  const priceOut = priceEnv("OPENAI_PRICE_OUTPUT_PER_MTOK");

  let cost = 0;
  let costed = false;
  if (priceIn !== undefined && priceOut !== undefined) {
    const nonCachedInput = Math.max(0, input - cachedInput);
    cost =
      (nonCachedInput * priceIn +
        cachedInput * (priceCached ?? priceIn) +
        output * priceOut) /
      1_000_000;
    costed = true;
  }

  return { input, cachedInput, output, reasoning, total, cost, costed };
}

/**
 * Logs a one-line token + estimated-cost breakdown AND persists the row to the
 * `Usage` sheet, so we can see — per real log — how much is spent on image
 * input vs. reasoning vs. output. The sheet is the durable record since Vercel
 * Hobby only keeps runtime logs briefly. Persisting is best-effort: a failure
 * here is logged but never propagated, so usage tracking can't break a meal.
 */
export async function recordModelUsage(
  action: string,
  images: number,
  usage: LanguageModelUsage | undefined,
): Promise<void> {
  if (!usage) {
    console.log(
      `[usage] ${action} images=${images} model=${MODEL_ID} effort=${REASONING_EFFORT} (no usage reported)`,
    );
    return;
  }

  const s = summarizeUsage(usage);
  const costSuffix = s.costed ? ` cost=$${s.cost.toFixed(4)}` : "";
  console.log(
    `[usage] ${action} images=${images} model=${MODEL_ID} effort=${REASONING_EFFORT} ` +
      `input=${s.input} (cached=${s.cachedInput}) output=${s.output} (reasoning=${s.reasoning}) ` +
      `total=${s.total}${costSuffix}`,
  );

  try {
    const now = new Date();
    const record = {
      timestamp: now.toISOString(),
      date: toDateKey(now),
      action,
      model: MODEL_ID,
      reasoning_effort: REASONING_EFFORT,
      images,
      input_tokens: s.input,
      cached_input_tokens: s.cachedInput,
      output_tokens: s.output,
      reasoning_tokens: s.reasoning,
      total_tokens: s.total,
      cost_usd: Number(s.cost.toFixed(6)),
    };
    // Persist off the critical path: `after` runs post-response (Vercel-safe);
    // fall back to fire-and-forget when there's no request context.
    const persist = () =>
      appendUsage(record).catch((err) =>
        console.error("recordModelUsage: failed to persist usage row", err),
      );
    try {
      after(persist);
    } catch {
      void persist();
    }
  } catch (err) {
    console.error("recordModelUsage: failed to persist usage row", err);
  }
}
