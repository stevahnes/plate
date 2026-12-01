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
} from "@/lib/ai";
import {
  getActiveGoals,
  getSettings,
  getWeeklyReviews,
  saveSettings,
} from "@/lib/sheets";
import { saveGoals } from "@/app/actions/goals";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";
import { SHEETS_TAGS } from "@/lib/queries";
import { DEFAULT_EXTRAS_RULES } from "@/lib/weekly";
import { MACROS } from "@/lib/macros";
import { formatGoalRange } from "@/lib/goals";
import type { ExtrasRules } from "@/lib/types";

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
    .describe("One short plain-language summary of the change, e.g. 'Stop counting protein shakes as extras and tighten the goal to ≤4.' Empty when has_change is false."),
  focus_metric: focusMetricSchema
    .nullable()
    .describe("The new tracked focus, or null if the focus isn't changing."),
  extras_add: z
    .array(z.string())
    .describe("Keywords to START counting as an extra (e.g. 'boba'). Empty if none."),
  extras_remove: z
    .array(z.string())
    .describe("Keywords to STOP counting as an extra (e.g. 'protein shake'). Empty if none."),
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
    getSettings(),
    getActiveGoals(),
    getWeeklyReviews(),
  ]);
  const latest = reviews[0] ?? null;
  const focus = settings.activeFocus ?? latest?.focus_metric ?? null;
  const rules = settings.extrasRules ?? DEFAULT_EXTRAS_RULES;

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

  return [
    `Current tracked focus: ${focusLine}.`,
    `Extras definition — counts as an extra if the meal description contains any of: ${rules.include.join(", ") || "(none)"}.`,
    `Never counts as an extra if it contains: ${rules.exclude.join(", ") || "(none)"}.`,
    "Current daily macro goals:",
    goalLines,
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
            "WEEKLY PLAN: the definition of an 'extra' (desserts/sweet drinks/fried sides/alcohol), " +
            "the single tracked weekly focus (metric + target + direction), and their daily macro goals. " +
            "Discuss naturally and ask a clarifying question if the request is ambiguous.\n\n" +
            "Only set proposed_change.has_change = true once you and the user have agreed on a concrete, " +
            "specific change to make now — then fill the exact new values (focus_metric and/or goals and/or " +
            "extras_add/extras_remove) and a one-line summary. If you're still discussing or need " +
            "clarification, set has_change = false, summary = \"\", focus_metric = null, goals = null, and " +
            "empty extras arrays. Never invent numbers the user didn't agree to. Keep replies short.\n\n" +
            "focus_metric.type is one of calorie_weekly_avg, protein_daily_avg, carbs_daily_avg, fat_daily_avg, " +
            "cholesterol_daily_avg, fibre_daily_avg, none. Set a sensible unit ('kcal','g','mg') and a short label.\n\n" +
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

function mergeExtrasRules(current: ExtrasRules, add: string[], remove: string[]): ExtrasRules {
  const norm = (s: string) => s.trim();
  const removeSet = new Set(remove.map((s) => norm(s).toLowerCase()).filter(Boolean));
  const include = [...current.include, ...add.map(norm)]
    .filter(Boolean)
    .filter((k) => !removeSet.has(k.toLowerCase()));
  const exclude = [...current.exclude, ...remove.map(norm)].filter(Boolean);
  // De-dupe case-insensitively, keep first spelling.
  const dedupe = (arr: string[]) => {
    const seen = new Set<string>();
    return arr.filter((k) => {
      const low = k.toLowerCase();
      if (seen.has(low)) return false;
      seen.add(low);
      return true;
    });
  };
  return { include: dedupe(include), exclude: dedupe(exclude) };
}

/** Persists an agreed change across the app (settings + goals) and busts caches. */
export async function applyPlanChange(change: PlanChange): Promise<ApplyResult> {
  try {
    await assertEditRole();

    const settingsPatch: {
      activeFocus?: PlanChange["focus_metric"];
      extrasRules?: ExtrasRules;
    } = {};

    if (change.focus_metric) settingsPatch.activeFocus = change.focus_metric;

    if (change.extras_add.length > 0 || change.extras_remove.length > 0) {
      const current = await getSettings();
      const rules = current.extrasRules ?? DEFAULT_EXTRAS_RULES;
      settingsPatch.extrasRules = mergeExtrasRules(rules, change.extras_add, change.extras_remove);
    }

    if (settingsPatch.activeFocus !== undefined || settingsPatch.extrasRules !== undefined) {
      await saveSettings(settingsPatch);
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
