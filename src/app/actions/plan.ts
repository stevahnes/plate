"use server";

import { revalidatePath, updateTag } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { generateObject } from "ai";
import {
  mealModel,
  mealProviderOptions,
  isAIConfigured,
  recordModelUsage,
  EVIDENCE_GUARDRAIL,
} from "@/lib/ai";
import {
  saveSettings,
} from "@/lib/sheets";
import { saveGoals } from "@/app/actions/goals";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";
import { cachedGoals, cachedSettings, cachedWeeklyReviews, SHEETS_TAGS } from "@/lib/queries";
import { MACROS } from "@/lib/macros";
import { formatGoalRange } from "@/lib/goals";
import { splitGoals } from "@/lib/week-plan";

async function assertEditRole(): Promise<void> {
  const editPasscode = process.env.APP_PASSCODE;
  if (!editPasscode) return;
  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  if (role !== "edit") {
    throw new Error("Edit access required. Please unlock with the edit passcode.");
  }
}

const focusMetricSchema = z.object({
  type: z.enum([
    "calorie_weekly_avg",
    "protein_daily_avg",
    "carbs_daily_avg",
    "fat_daily_avg",
    "cholesterol_daily_avg",
    "fibre_daily_avg",
    "none",
  ]),
  target: z.number(),
  direction: z.enum(["at_most", "at_least", "around"]),
  unit: z.string(),
  label: z.string(),
});

const goalRangeSchema = z.object({ min: z.number(), max: z.number() });
const goalsSchema = z.object({
  calories: goalRangeSchema,
  protein_g: goalRangeSchema,
  carbs_g: goalRangeSchema,
  fats_g: goalRangeSchema,
  cholesterol_mg: goalRangeSchema,
  fibre_g: goalRangeSchema,
});

/** The structured change the coach proposes (OpenAI-strict-safe: all keys present). */
const planChangeSchema = z.object({
  has_change: z
    .boolean()
    .describe("True only once you and the user have converged on a concrete change to make now."),
  summary: z
    .string()
    .describe("One short plain-language summary of the change, e.g. 'Raise the protein floor to 150 g and track protein daily.' Empty when has_change is false."),
  focus_metric: focusMetricSchema
    .nullable()
    .describe("The new tracked focus, or null if the focus isn't changing."),
  goals: goalsSchema
    .nullable()
    .describe("New DAILY macro goal ranges, or null if goals aren't changing."),
});

const discussSchema = z.object({
  reply: z
    .string()
    .describe("A short, friendly markdown reply continuing the conversation (1–4 sentences)."),
  proposed_change: planChangeSchema,
});

export type PlanChange = z.infer<typeof planChangeSchema>;

export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

export interface DiscussResult {
  ok: boolean;
  reply?: string;
  change?: PlanChange;
  error?: string;
}

/** Builds the current-state context block the coach reasons over. */
async function planContext(): Promise<string> {
  const [settings, goals, reviews] = await Promise.all([
    cachedSettings(),
    cachedGoals(),
    cachedWeeklyReviews(),
  ]);
  const latest = reviews[0] ?? null;
  const focus = settings.activeFocus ?? latest?.focus_metric ?? null;

  const goalLines = MACROS.map(
    (m) => `- ${m.label}: ${formatGoalRange(goals[m.key], m.unit)}`,
  ).join("\n");

  const focusLine = focus
    ? `${focus.label} ${focus.direction === "at_most" ? "≤" : focus.direction === "at_least" ? "≥" : "~"} ${focus.target} ${focus.unit} (type: ${focus.type})`
    : "none set";

  const statsLine = latest?.stats
    ? `Last reviewed week: avg ${Math.round(latest.stats.averages.calories)} kcal / ${Math.round(
        latest.stats.averages.protein_g,
      )}g protein / ${Math.round(latest.stats.averages.carbs_g)}g carbs / ${Math.round(
        latest.stats.averages.fats_g,
      )}g fat / ${Math.round(latest.stats.averages.cholesterol_mg)}mg cholesterol / ${Math.round(
        latest.stats.averages.fibre_g,
      )}g fibre over ${latest.stats.loggedDays} logged days.`
    : "No reviewed week yet.";

  // Read-only here: the chat can change goals and the focus, but the split policy
  // is edited on /goals. Surfacing it keeps the coach from proposing daily
  // numbers that ignore which half of the week they would land in.
  const split = settings.weekSplit;
  const splitLine = split.enabled
    ? `Weekday/weekend split is ON (+${split.weekendBoostPct}% on Sat–Sun, weekdays tightened to ` +
      `match so the weekly budget is unchanged). The goals above are the weekly AVERAGE. ` +
      `Mon–Thu calories ${formatGoalRange(splitGoals(goals, split).weekday.calories, "kcal")}, ` +
      `Sat–Sun ${formatGoalRange(splitGoals(goals, split).weekend.calories, "kcal")}. ` +
      `Friday relaxes only if Mon–Thu lands within ${split.calorieThresholdPct}% of its calorie ` +
      `budget and ${split.proteinThresholdPct}% of its protein floor. ` +
      `It is configured on the Goals page, not here.`
    : "Weekday/weekend split is OFF — one goal set applies to every day.";

  return [
    `Current tracked focus: ${focusLine}.`,
    "Current daily macro goals:",
    goalLines,
    splitLine,
    statsLine,
  ].join("\n");
}

/**
 * One turn of the "discuss my goal" conversation. Returns the coach's reply and a
 * structured `proposed_change` (apply it with `applyPlanChange`).
 */
export async function discussGoal(args: { messages: ChatTurn[] }): Promise<DiscussResult> {
  try {
    await assertEditRole();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Edit access required." };
  }
  if (!isAIConfigured()) {
    return { ok: false, error: "AI is not configured. Set OPENAI_API_KEY." };
  }
  if (args.messages.length === 0) {
    return { ok: false, error: "Say something to start the conversation." };
  }

  try {
    const context = await planContext();
    const { object, usage } = await generateObject({
      model: mealModel,
      schema: discussSchema,
      providerOptions: mealProviderOptions,
      messages: [
        {
          role: "system",
          content:
            "You are the user's friendly, practical nutrition coach. You help them adjust their " +
            "WEEKLY PLAN: the single tracked weekly focus (metric + target + direction) and their daily " +
            "macro goals. Discuss naturally and ask a clarifying question if the request is ambiguous.\n\n" +
            "Only set proposed_change.has_change = true once you and the user have agreed on a concrete, " +
            "specific change to make now — then fill the exact new values (focus_metric and/or goals) and a " +
            "one-line summary. If you're still discussing or need clarification, set has_change = false, " +
            "summary = \"\", focus_metric = null, and goals = null. Never invent numbers the user didn't " +
            "agree to. Keep replies short.\n\n" +
            "focus_metric.type is one of calorie_weekly_avg, protein_daily_avg, carbs_daily_avg, fat_daily_avg, " +
            "cholesterol_daily_avg, fibre_daily_avg, none. Set a sensible unit ('kcal','g','mg') and a short label.\n\n" +
            EVIDENCE_GUARDRAIL +
            "\n\n" +
            `Current plan:\n${context}`,
        },
        ...args.messages.map((t) => ({ role: t.role, content: t.text })),
      ],
    });

    await recordModelUsage("discussGoal", 0, usage);
    return { ok: true, reply: object.reply, change: object.proposed_change };
  } catch (err) {
    console.error("discussGoal failed", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Couldn't reach the coach. Try again.",
    };
  }
}

export interface ApplyResult {
  ok: boolean;
  error?: string;
}

/** Persists an agreed change across the app (settings + goals) and busts caches. */
export async function applyPlanChange(change: PlanChange): Promise<ApplyResult> {
  try {
    await assertEditRole();

    if (change.focus_metric) {
      await saveSettings({ activeFocus: change.focus_metric });
      updateTag(SHEETS_TAGS.settings);
    }

    if (change.goals) {
      const res = await saveGoals(change.goals);
      if (!res.ok) return { ok: false, error: res.error ?? "Couldn't apply the goal change." };
    }

    revalidatePath("/");
    revalidatePath("/weekly");
    revalidatePath("/goals");
    return { ok: true };
  } catch (err) {
    console.error("applyPlanChange failed", err);
    return { ok: false, error: err instanceof Error ? err.message : "Couldn't apply the change." };
  }
}
