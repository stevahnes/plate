"use server";

import { randomUUID } from "crypto";
import { revalidatePath, updateTag } from "next/cache";
import { cookies } from "next/headers";
import { generateObject } from "ai";
import {
  mealModel,
  mealProviderOptions,
  isAIConfigured,
  recordModelUsage,
} from "@/lib/ai";
import {
  getActiveGoals,
  getLogs,
  getWeeklyReview,
  upsertWeeklyReview,
} from "@/lib/sheets";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";
import { SHEETS_TAGS } from "@/lib/queries";
import { addDaysKey, buildWeeklyStats } from "@/lib/weekly";
import { MACROS } from "@/lib/macros";
import { formatGoalRange } from "@/lib/goals";
import {
  weeklyReviewSchema,
  type Goals,
  type WeeklyReview,
  type WeeklyStats,
} from "@/lib/types";

async function assertEditRole(): Promise<void> {
  const editPasscode = process.env.APP_PASSCODE;
  if (!editPasscode) return;

  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  if (role !== "edit") {
    throw new Error("Edit access required. Please unlock with the edit passcode.");
  }
}

export interface GenerateReviewResult {
  ok: boolean;
  review?: WeeklyReview;
  error?: string;
  /** Set when the week simply had nothing logged — not an error to surface red. */
  reason?: "no_data";
}

const WEEKDAY_ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Renders the deterministic figures as a compact text block for the prompt. */
function statsToPrompt(stats: WeeklyStats, goals: Goals): string {
  const r0 = (n: number) => Math.round(n);

  const table = stats.days
    .map((d, i) => {
      const day = WEEKDAY_ORDER[i] ?? d.label;
      if (!d.logged) return `${day} (${d.date}): no meals logged`;
      return (
        `${day} (${d.date}): ${r0(d.calories)} kcal | ${r0(d.protein_g)}g protein | ` +
        `${r0(d.carbs_g)}g carbs | ${r0(d.fats_g)}g fat | ${r0(d.cholesterol_mg)}mg chol | ${r0(d.fibre_g)}g fibre`
      );
    })
    .join("\n");

  const avg = stats.averages;
  const avgLine =
    `Daily averages (over ${stats.loggedDays} logged days): ` +
    `${r0(avg.calories)} kcal, ${r0(avg.protein_g)}g protein, ${r0(avg.carbs_g)}g carbs, ` +
    `${r0(avg.fats_g)}g fat, ${r0(avg.cholesterol_mg)}mg cholesterol, ${r0(avg.fibre_g)}g fibre`;

  const totalsLine = `Week total calories: ${r0(stats.totals.calories)} kcal across ${stats.loggedDays} logged days.`;

  const goalLines = MACROS.map(
    (m) => `- ${m.label}: daily goal ${formatGoalRange(goals[m.key], m.unit)}`,
  ).join("\n");

  const extrasList =
    stats.extras.length === 0
      ? "None detected."
      : stats.extras
          .map((e) => `- ${e.description} (${e.date}): ${e.calories} kcal`)
          .join("\n");

  const biggest = [...stats.days]
    .filter((d) => d.logged)
    .sort((a, b) => b.calories - a.calories)
    .slice(0, 3)
    .map((d) => `- ${d.label} (${d.date}): ${r0(d.calories)} kcal, ${r0(d.fats_g)}g fat`)
    .join("\n");

  return [
    `Week: ${stats.week_start} to ${stats.week_end} (Mon–Sun).`,
    "",
    "Daily log:",
    table,
    "",
    avgLine,
    totalsLine,
    `Days over the calorie ceiling: ${stats.daysOverCalorieCeiling}.`,
    "",
    "Current DAILY goals (floor/ceiling):",
    goalLines,
    "",
    `"Extras" detected (desserts, sweet drinks, fried sides, alcohol) — ${stats.extrasCount} items totalling ${stats.extrasCalories} kcal:`,
    extrasList,
    "",
    "Highest-calorie days:",
    biggest,
  ].join("\n");
}

/**
 * Generates (and persists) the weekly nutritionist-style review for the week
 * whose Monday is `weekStart`. Figures are computed in code; the model writes the
 * narrative and picks the coming week's focus. Idempotent per week — regenerating
 * overwrites in place.
 */
export async function generateWeeklyReview(args: {
  weekStart: string;
  tz: string;
}): Promise<GenerateReviewResult> {
  const { weekStart, tz } = args;

  try {
    await assertEditRole();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Edit access required." };
  }

  if (!isAIConfigured()) {
    return { ok: false, error: "AI is not configured. Set OPENAI_API_KEY to generate reviews." };
  }

  try {
    const [logs, goals] = await Promise.all([getLogs(), getActiveGoals()]);
    const stats = buildWeeklyStats(logs, weekStart, goals, tz);

    if (stats.loggedDays === 0) {
      return { ok: false, reason: "no_data", error: "No meals were logged for this week." };
    }

    const previous = await getWeeklyReview(addDaysKey(weekStart, -7));
    const continuity = previous
      ? `Last week's focus was: "${previous.focus_headline}" (${previous.focus_detail}). ` +
        `Last week's extras count was ${previous.stats?.extrasCount ?? "unknown"}. ` +
        `Reference this for continuity (e.g. "last week 11 → this week ${stats.extrasCount}").`
      : "This is the first weekly review — no previous week to compare against.";

    const { object, usage } = await generateObject({
      model: mealModel,
      schema: weeklyReviewSchema,
      providerOptions: mealProviderOptions,
      messages: [
        {
          role: "system",
          content:
            "You are an encouraging, specific registered nutritionist writing a weekly review of a " +
            "client's food log. The client is building muscle while losing some body fat, and is " +
            "managing LDL cholesterol. Mirror a real nutritionist's voice: lead with what went well, " +
            "be concrete about what held them back (name the actual meals and their calories), and end " +
            "with ONE clear, achievable focus for the coming week.\n\n" +
            "CRITICAL: Use the exact figures provided — never invent or alter numbers. All calories, " +
            "grams and counts come from the data block. Fibre is now tracked, so you may reference it " +
            "numerically. Cholesterol here is dietary cholesterol (mg); when discussing LDL, talk about " +
            "saturated-fat sources qualitatively since saturated fat isn't measured separately.\n\n" +
            "Choose a focus_metric the app can track automatically: 'extras_count' (desserts/sweet " +
            "drinks/fried sides/alcohol), 'calorie_weekly_avg', 'protein_daily_avg', 'fat_daily_avg', " +
            "'fibre_daily_avg', or 'none' for a purely behavioural focus. Set a concrete target and the " +
            "right direction. Only propose adjusted goals when the data genuinely warrants it; otherwise " +
            "return proposed_goals = null. Keep the body tight — snippets carry the headline numbers, the " +
            "body carries the analysis.",
        },
        {
          role: "user",
          content: `${continuity}\n\nHere is the week's data:\n\n${statsToPrompt(stats, goals)}`,
        },
      ],
    });

    await recordModelUsage("generateWeeklyReview", 0, usage);

    const generatedAt = new Date().toISOString();
    const proposedGoals: Goals | null = object.proposed_goals
      ? { timestamp: generatedAt, ...object.proposed_goals }
      : null;

    const review: WeeklyReview = {
      id: randomUUID(),
      week_start: weekStart,
      generated_at: generatedAt,
      model: process.env.OPENAI_MODEL ?? "gpt-5.5",
      headline: object.headline,
      snippets: object.snippets,
      body_markdown: object.body_markdown,
      focus_headline: object.focus_headline,
      focus_detail: object.focus_detail,
      focus_metric: object.focus_metric,
      proposed_goals: proposedGoals,
      goals_rationale: object.goals_rationale,
      stats,
    };

    await upsertWeeklyReview(review);
    updateTag(SHEETS_TAGS.weeklyReviews);
    revalidatePath("/weekly");
    revalidatePath("/");

    return { ok: true, review };
  } catch (err) {
    console.error("generateWeeklyReview failed", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to generate the weekly review.",
    };
  }
}
