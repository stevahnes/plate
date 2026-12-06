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
  EVIDENCE_GUARDRAIL,
} from "@/lib/ai";
import { saveSettings, upsertWeeklyReview } from "@/lib/sheets";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";
import {
  cachedGoals,
  cachedLogs,
  cachedSettings,
  cachedWeeklyReviews,
  SHEETS_TAGS,
} from "@/lib/queries";
import { addDaysKey, buildWeeklyStats } from "@/lib/weekly";
import { MACROS } from "@/lib/macros";
import { formatGoalRange } from "@/lib/goals";
import { assessMidweek, splitGoals } from "@/lib/week-plan";
import {
  weeklyReviewSchema,
  type Goals,
  type WeeklyReview,
  type WeeklyStats,
  type WeekSplitPolicy,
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
function statsToPrompt(stats: WeeklyStats, goals: Goals, weekSplit: WeekSplitPolicy): string {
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

  // With the split on, judging every day against the base numbers would read a
  // planned weekend as a failure. Spell out which target each day actually had.
  let splitBlock = "";
  if (weekSplit.enabled) {
    const { weekday, weekend } = splitGoals(goals, weekSplit);
    const a = assessMidweek(stats.days.slice(0, 4), goals, weekSplit);
    const splitLines = MACROS.map(
      (m) =>
        `- ${m.label}: Mon–Thu ${formatGoalRange(weekday[m.key], m.unit)} | ` +
        `Sat–Sun ${formatGoalRange(weekend[m.key], m.unit)}`,
    ).join("\n");
    splitBlock = [
      "",
      "WEEKDAY/WEEKEND SPLIT IS ACTIVE. The goals above are the weekly AVERAGE; each day was",
      "actually held to the targets below. The weekly budget is identical either way — weekdays",
      "are tightened by exactly what the weekend is given — so a bigger Sat/Sun is PLANNED, not a",
      "slip. Judge each day against its own column and never call a within-target weekend a",
      "blowout. Protein and fibre floors are held every day.",
      splitLines,
      `Friday was treated as ${a.relaxed ? "RELAXED" : "STRICT"} (Mon–Thu: ${r0(a.calories)} kcal ` +
        `vs a ${r0(a.calorieBudget)} kcal budget, ${r0(a.protein)}g protein vs a ` +
        `${r0(a.proteinTarget)}g target over ${a.loggedDays} logged days).`,
    ].join("\n");
  }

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
    splitBlock,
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
    const [logs, goals, settings] = await Promise.all([
      cachedLogs(),
      cachedGoals(),
      cachedSettings(),
    ]);
    const stats = buildWeeklyStats(logs, weekStart, goals, tz);

    if (stats.loggedDays === 0) {
      return { ok: false, reason: "no_data", error: "No meals were logged for this week." };
    }

    const reviews = await cachedWeeklyReviews();
    const previous = reviews.find((r) => r.week_start === addDaysKey(weekStart, -7)) ?? null;
    const continuity = previous
      ? `Last week's focus was: "${previous.focus_headline}" (${previous.focus_detail}). ` +
        `Reference it for continuity and note week-over-week movement in the figures where relevant.`
      : "This is the first weekly review — no previous week to compare against.";

    const { object, usage } = await generateObject({
      model: mealModel,
      schema: weeklyReviewSchema,
      providerOptions: mealProviderOptions,
      messages: [
        {
          role: "system",
          content:
            "You are a sharp, encouraging nutritionist writing a SCANNABLE weekly recap — not an essay. " +
            "The client is building muscle while losing a little body fat and managing LDL cholesterol. " +
            "Write like a great coach texting a busy client: punchy, concrete, zero filler.\n\n" +
            "Output rules:\n" +
            "- headline: ONE upbeat sentence capturing the week.\n" +
            "- snippets: 3–5 at-a-glance numbers.\n" +
            "- wins: 2–4 short fragments (<~10 words each), no full sentences.\n" +
            "- watch_outs: 2–4 specific meals/items that cost the most, biggest first, each with its cost " +
            "('870 kcal · 74g fat'). Name the actual item from the data. No generic advice.\n" +
            "- note: at most ONE short aside on fibre/cholesterol/trend, else empty string. Never repeat " +
            "numbers already in snippets.\n" +
            "- focus_headline / focus_detail: ONE achievable focus for next week (detail ≤ 2 sentences).\n\n" +
            "CRITICAL: Use the exact figures provided — never invent or alter numbers. Cholesterol is " +
            "dietary cholesterol (mg); discuss LDL via saturated-fat sources qualitatively (saturated fat " +
            "isn't measured). Be brief everywhere — prefer fragments over sentences. Do NOT write long prose.\n\n" +
            "Choose a focus_metric the app tracks automatically. It MUST map to a tracked macro so the " +
            "target is objective and the client can verify it: 'calorie_weekly_avg', 'protein_daily_avg', " +
            "'carbs_daily_avg', 'fat_daily_avg', 'cholesterol_daily_avg', 'fibre_daily_avg', or 'none'. " +
            "Set a concrete target, direction, and unit. Only set proposed_goals when the data genuinely " +
            "warrants a target change; otherwise null.\n\n" +
            EVIDENCE_GUARDRAIL,
        },
        {
          role: "user",
          content: `${continuity}\n\nHere is the week's data:\n\n${statsToPrompt(stats, goals, settings.weekSplit)}`,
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
      wins: object.wins,
      watch_outs: object.watch_outs,
      note: object.note,
      body_markdown: "", // replaced by structured wins/watch_outs/note
      focus_headline: object.focus_headline,
      focus_detail: object.focus_detail,
      focus_metric: object.focus_metric,
      proposed_goals: proposedGoals,
      goals_rationale: object.goals_rationale,
      stats,
    };

    await upsertWeeklyReview(review);
    // Seed the live tracked focus from this review so the dashboard has a stable
    // goal (the user can later override it via the "Adjust my goal with AI" chat).
    await saveSettings({ activeFocus: object.focus_metric });
    updateTag(SHEETS_TAGS.weeklyReviews);
    updateTag(SHEETS_TAGS.settings);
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
