import { NextResponse } from "next/server";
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
import { getActiveGoals, getLogs, getSettings } from "@/lib/sheets";
import { sumTotals } from "@/lib/nutrition";
import { evaluateGoal } from "@/lib/goals";
import { computeWeekPacing } from "@/lib/insights";
import { currentWeekStart, logsInWeek, weekDayKeys } from "@/lib/weekly";
import { MACROS } from "@/lib/macros";
import { dateKeyInZone } from "@/lib/utils";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";
import type { MealLog } from "@/lib/types";

export const dynamic = "force-dynamic";

const coachSchema = z.object({
  headline: z
    .string()
    .describe("A 2-5 word verdict, e.g. 'Grab some protein', 'Skip the snack', 'You're on track'."),
  advice: z
    .string()
    .describe("A friendly, specific 1-4 sentence coaching reply (markdown) grounded in the context."),
});

/**
 * Buckets the user's *local* hour into a coarse part of day and pairs it with
 * explicit guidance so the coach never recommends a heavy meal at, say, 11pm.
 */
function timeContext(hour: number): { label: string; guidance: string } {
  if (hour >= 5 && hour < 11)
    return { label: "morning", guidance: "Breakfast is appropriate — a full meal is fine." };
  if (hour >= 11 && hour < 15)
    return { label: "midday", guidance: "Lunch is appropriate — a full meal is fine." };
  if (hour >= 15 && hour < 17)
    return { label: "afternoon", guidance: "Between meals — a snack is more appropriate than a full meal." };
  if (hour >= 17 && hour < 21)
    return { label: "evening", guidance: "Dinner is appropriate — a full meal is fine." };
  if (hour >= 21 && hour < 24)
    return {
      label: "late evening",
      guidance:
        "It is late. Do NOT recommend a full meal. Prefer a light snack, something easy to digest, or simply hydration if the day's targets are already met.",
    };
  return {
    label: "overnight",
    guidance:
      "It is the middle of the night. Strongly discourage a full meal. Suggest water/herbal tea or, at most, a very light snack if genuinely hungry.",
  };
}

/** Validates a client-supplied IANA timezone, falling back to the server's zone. */
function resolveTimeZone(raw: unknown): string {
  const candidate = typeof raw === "string" ? raw.trim() : "";
  if (!candidate) return Intl.DateTimeFormat().resolvedOptions().timeZone;
  try {
    return Intl.DateTimeFormat("en-US", { timeZone: candidate }).resolvedOptions().timeZone;
  } catch {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  }
}

export async function POST(request: Request) {
  // The coach is an edit-only feature — view-only sessions can't burn AI tokens.
  if (process.env.APP_PASSCODE) {
    const store = await cookies();
    const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
    if (role !== "edit") {
      return NextResponse.json({ error: "Edit access required to ask the coach." }, { status: 403 });
    }
  }

  if (!isAIConfigured()) {
    return NextResponse.json({ error: "AI is not configured. Set OPENAI_API_KEY." }, { status: 503 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    prompt?: unknown;
    hour?: unknown;
    localTime?: unknown;
    tz?: unknown;
  };

  const prompt =
    (typeof body.prompt === "string" && body.prompt.trim()) || "What should I do right now?";
  const hourNum = Number(body.hour);
  const hour = Number.isInteger(hourNum) && hourNum >= 0 && hourNum <= 23 ? hourNum : new Date().getHours();
  const localTime = typeof body.localTime === "string" ? body.localTime.trim() : "";
  const timeZone = resolveTimeZone(body.tz);

  try {
    const [goals, allLogs, settings] = await Promise.all([
      getActiveGoals(),
      getLogs(),
      getSettings(),
    ]);

    const today = dateKeyInZone(new Date(), timeZone);
    const todayLogs = allLogs.filter(
      (l: MealLog) => dateKeyInZone(new Date(l.timestamp), timeZone) === today,
    );
    const totals = sumTotals(todayLogs);
    const { label: timeOfDay, guidance } = timeContext(hour);

    const eatenSummary =
      todayLogs.length === 0
        ? "Nothing logged yet today."
        : todayLogs
            .slice()
            .sort((a: MealLog, b: MealLog) => (a.timestamp < b.timestamp ? -1 : 1))
            .map((l: MealLog) => `- ${l.meal_type}: ${l.description} (${l.calories} kcal)`)
            .join("\n");

    // Today, each macro relative to its floor/ceiling.
    const goalSummary = MACROS.map((m) => {
      const consumed = Math.round(totals[m.key]);
      const r = goals[m.key];
      const e = evaluateGoal(consumed, r);
      if (e.kind === "none") return `${m.label}: ${consumed}${m.unit} eaten (no goal set)`;
      const bounds: string[] = [];
      if (e.hasMin) bounds.push(`floor ${r.min}`);
      if (e.hasMax) bounds.push(`ceiling ${r.max}`);
      let status: string;
      if (e.kind === "over") status = `OVER ceiling by ${e.overBy}${m.unit}`;
      else if (e.kind === "under") status = `needs ${e.toFloor}${m.unit} more to reach the floor`;
      else status = e.hasMax ? `${e.toCeiling}${m.unit} of headroom before the ceiling` : "floor reached";
      return `${m.label}: ${consumed}${m.unit} eaten (${bounds.join(", ")}) — ${status}`;
    }).join("\n");

    // Week pacing: where they are vs. where they should be by now.
    const cw = currentWeekStart(new Date(), timeZone);
    const keys = weekDayKeys(cw);
    const idx = keys.indexOf(today);
    const daysElapsed = idx >= 0 ? idx + 1 : 7;
    const daysLeft = idx >= 0 ? 7 - idx : 1;
    const weekTotals = sumTotals(logsInWeek(allLogs, cw, timeZone));
    const flagged = computeWeekPacing(weekTotals, goals, daysElapsed, daysLeft).filter(
      (i) => i.kind !== "ok",
    );
    const pacingSummary =
      flagged.length === 0
        ? "On track across all macros for this point in the week."
        : flagged
            .map(
              (i) =>
                `- ${i.macro.label}: ${i.kind === "watch" ? "on pace to EXCEED" : "BEHIND pace"} — ` +
                `${i.used}/${i.weeklyTarget} ${i.macro.unit} so far this week (${i.action})`,
            )
            .join("\n");

    const focus = settings.activeFocus;
    const focusLine =
      focus && focus.type !== "none"
        ? `${focus.label} ${focus.direction === "at_most" ? "≤" : focus.direction === "at_least" ? "≥" : "~"} ${focus.target} ${focus.unit}`
        : "none set";

    const { object, usage } = await generateObject({
      model: mealModel,
      schema: coachSchema,
      providerOptions: mealProviderOptions,
      messages: [
        {
          role: "system",
          content:
            "You are the user's personal nutrition & wellness coach. They send a free-form message " +
            "(e.g. 'I'm feeling peckish', 'what should I eat', 'how am I doing', 'can I drink tonight?'). " +
            "Reply like a sharp, encouraging coach texting a client: concrete, practical, zero filler, " +
            "1-4 short sentences.\n\n" +
            "Ground EVERY answer in the context provided:\n" +
            "- Time of day: follow the time guidance strictly; never push a heavy meal late at night.\n" +
            "- Today vs goals: if a macro is below its floor (especially protein), steer toward closing it; " +
            "if at/over a ceiling (calories, fat, cholesterol), steer toward a light/near-zero option or skipping.\n" +
            "- Week pacing: if they're on pace to exceed a ceiling or behind a floor, factor that in.\n" +
            "- Their current focus: keep it front of mind.\n\n" +
            "It is completely valid to advise NOT eating (water/herbal tea), to suggest a walk, hydration, or " +
            "timing. When you name a food, be specific and realistic for the hour, and don't just repeat what " +
            "they already ate today — complement it. Never invent numbers; use the figures given. If the " +
            "message isn't about food, still coach helpfully toward their goals.\n\n" +
            EVIDENCE_GUARDRAIL,
        },
        {
          role: "user",
          content:
            `The user says: "${prompt}"\n\n` +
            `--- CONTEXT ---\n` +
            `Local time: ${localTime || `${hour}:00`} (${timeOfDay}).\n` +
            `Time guidance: ${guidance}\n` +
            `Current weekly focus: ${focusLine}\n\n` +
            `Today vs. goals (floor/ceiling):\n${goalSummary}\n\n` +
            `This week's pacing:\n${pacingSummary}\n\n` +
            `Already eaten today:\n${eatenSummary}`,
        },
      ],
    });

    await recordModelUsage("coach", 0, usage);

    const caloriesEval = evaluateGoal(Math.round(totals.calories), goals.calories);
    const proteinEval = evaluateGoal(Math.round(totals.protein_g), goals.protein_g);
    const remaining = {
      calories: caloriesEval.hasMax
        ? Math.round(goals.calories.max - totals.calories)
        : caloriesEval.hasMin
          ? Math.round(goals.calories.min - totals.calories)
          : 0,
      protein_g: proteinEval.toFloor,
    };

    return NextResponse.json({
      headline: object.headline,
      advice: object.advice,
      remaining,
      timeOfDay,
    });
  } catch (err) {
    console.error("coach route failed", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to reach the coach." },
      { status: 500 },
    );
  }
}
