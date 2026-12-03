import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { generateObject } from "ai";
import { mealModel, isAIConfigured } from "@/lib/ai";
import { getActiveGoals, getLogs } from "@/lib/sheets";
import { sumTotals } from "@/lib/nutrition";
import { evaluateGoal } from "@/lib/goals";
import { MACROS } from "@/lib/macros";
import { dateKeyInZone } from "@/lib/utils";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";
import type { MealLog } from "@/lib/types";

export const dynamic = "force-dynamic";

const suggestionSchema = z.object({
  headline: z
    .string()
    .describe("A 2-4 word verdict, e.g. 'A light snack', 'Skip eating', 'Protein-forward dinner'."),
  suggestion: z
    .string()
    .describe("A friendly, specific 1-2 sentence recommendation grounded in the context."),
});

/**
 * Buckets the user's *local* hour into a coarse part of day and pairs it with
 * explicit guidance so the model never recommends a heavy meal at, say, 11pm.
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
      "It is the middle of the night. Strongly discourage eating a full meal. Suggest water/herbal tea or, at most, a very light snack if genuinely hungry.",
  };
}

/**
 * Validates a client-supplied IANA timezone by asking Intl to use it, falling
 * back to the server's zone. Guards against a junk `tz` param throwing a
 * RangeError deeper in the request.
 */
function resolveTimeZone(raw: string | null): string {
  const candidate = raw?.trim();
  if (!candidate) return Intl.DateTimeFormat().resolvedOptions().timeZone;
  try {
    return Intl.DateTimeFormat("en-US", { timeZone: candidate }).resolvedOptions().timeZone;
  } catch {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  }
}


export async function GET(request: Request) {
  // Meal suggestions are an edit-only feature. When an edit passcode is
  // configured, view-only sessions are not allowed to generate them.
  if (process.env.APP_PASSCODE) {
    const store = await cookies();
    const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
    if (role !== "edit") {
      return NextResponse.json(
        { error: "Edit access required to generate meal suggestions." },
        { status: 403 }
      );
    }
  }

  if (!isAIConfigured()) {
    return NextResponse.json(
      { error: "AI is not configured. Set OPENAI_API_KEY." },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const location = searchParams.get("location")?.trim() || "";

  // The client passes its *local* hour so time-of-day reasoning reflects the
  // user's timezone rather than the server's.
  const hourParam = Number(searchParams.get("hour"));
  const hour = Number.isInteger(hourParam) && hourParam >= 0 && hourParam <= 23
    ? hourParam
    : new Date().getHours();
  const localTime = searchParams.get("localTime")?.trim() || "";

  // Likewise the client's IANA zone, so "today" here means the user's day rather
  // than the deploy region's. Falls back to the server zone if it's missing or
  // not a zone this runtime recognizes.
  const timeZone = resolveTimeZone(searchParams.get("tz"));

  try {
    const [goals, allLogs] = await Promise.all([getActiveGoals(), getLogs()]);
    const today = dateKeyInZone(new Date(), timeZone);
    const logs = allLogs.filter(
      (l: MealLog) => dateKeyInZone(new Date(l.timestamp), timeZone) === today,
    );
    const totals = sumTotals(logs);

    const { label: timeOfDay, guidance } = timeContext(hour);

    const eatenSummary =
      logs.length === 0
        ? "Nothing logged yet today."
        : logs
            .slice()
            .sort((a: MealLog, b: MealLog) => (a.timestamp < b.timestamp ? -1 : 1))
            .map((l: MealLog) => `- ${l.meal_type}: ${l.description} (${l.calories} kcal)`)
            .join("\n");

    // Describe each macro relative to its floor/ceiling so the model can
    // distinguish "need more" (below floor) from "stop" (near/over ceiling).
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

    const caloriesEval = evaluateGoal(Math.round(totals.calories), goals.calories);
    const proteinEval = evaluateGoal(Math.round(totals.protein_g), goals.protein_g);
    // Signed calorie headroom (negative = over ceiling) and protein still owed.
    const remaining = {
      calories: caloriesEval.hasMax
        ? Math.round(goals.calories.max - totals.calories)
        : caloriesEval.hasMin
          ? Math.round(goals.calories.min - totals.calories)
          : 0,
      protein_g: proteinEval.toFloor,
    };

    const { object } = await generateObject({
      model: mealModel,
      schema: suggestionSchema,
      messages: [
        {
          role: "system",
          content:
            "You are a registered dietitian giving a single, practical 'what should I eat next' suggestion. " +
            "Reason over the whole day, not just one number. Goals are expressed as a floor (eat at least) " +
            "and/or a ceiling (stay under). Rules:\n" +
            "1. Respect the time of day — follow the time guidance strictly; never suggest a heavy meal late at night.\n" +
            "2. Honor floors and ceilings: if a macro is below its floor (especially protein), bias the suggestion " +
            "toward closing that gap. If a macro is at or over its ceiling (e.g. calories, cholesterol), recommend " +
            "skipping or a light/near-zero option and avoid pushing past it.\n" +
            "3. Do not repeat foods the user has already eaten today; complement them instead.\n" +
            "4. Tailor the idea to the user's location and what's realistically available at this hour.\n" +
            "5. It is completely valid to recommend NOT eating (e.g. just water or herbal tea) when that's the healthiest call.\n" +
            "Keep the suggestion concrete and under 2 sentences.",
        },
        {
          role: "user",
          content:
            `Local time: ${localTime || `${hour}:00`} (${timeOfDay}).\n` +
            `Time guidance: ${guidance}\n\n` +
            `Location: ${location || "unknown — keep the idea generic"}\n\n` +
            `Today vs. goals (floor/ceiling):\n${goalSummary}\n\n` +
            `Already eaten today:\n${eatenSummary}`,
        },
      ],
    });

    return NextResponse.json({
      headline: object.headline,
      suggestion: object.suggestion,
      remaining,
      timeOfDay,
      mealsLogged: logs.length,
    });
  } catch (err) {
    console.error("suggest route failed", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate suggestion." },
      { status: 500 }
    );
  }
}
