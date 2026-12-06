import "server-only";
import { cachedGoals, cachedLogs, cachedSettings, cachedWorkouts } from "./queries";
import { sumTotals } from "./nutrition";
import { evaluateGoal } from "./goals";
import { computeWeekPacing } from "./insights";
import { currentWeekStart, dayKeyForLog, logsInWeek, weekDayKeys } from "./weekly";
import { weekPlanForDay } from "./week-plan";
import { MACROS } from "./macros";
import { dateKeyInZone, hourInZone } from "./utils";
import type { CoachTrigger, MealLog, Workout } from "./types";

/**
 * Shared context builder for every coaching call (the free-form Coach and the
 * event-driven nudge). Assembles today's intake vs floor/ceiling goals, the
 * week's pacing, the active focus, and today's workouts into one prompt block —
 * so all coaching reasons over the same grounded picture.
 */

/** Coarse part of day + guidance so the coach never pushes a heavy meal at 11pm. */
export function timeContext(hour: number): { label: string; guidance: string } {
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
export function resolveTimeZone(raw: unknown): string {
  const candidate = typeof raw === "string" ? raw.trim() : "";
  if (!candidate) return Intl.DateTimeFormat().resolvedOptions().timeZone;
  try {
    return Intl.DateTimeFormat("en-US", { timeZone: candidate }).resolvedOptions().timeZone;
  } catch {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  }
}

/** Extra context lines injected into the nudge prompt for a trigger event. */
export interface TriggerContextBlock {
  /** One user-facing line describing the event (goes into the user message). */
  line: string;
  /** Directive for the model (goes into the system prompt). */
  guidance: string;
}

export interface CoachContext {
  /** The full grounded context block to hand the model. */
  contextText: string;
  /** Signed calorie headroom (negative = over) and protein still owed today. */
  remaining: { calories: number; protein_g: number };
  timeOfDay: string;
  /** Non-null when a specific event triggered this call (the per-day nudge). */
  trigger: TriggerContextBlock | null;
}

/** How long after a workout we treat the user as "needing to refuel". */
const POST_WORKOUT_WINDOW_MIN = 90;

/**
 * Builds the event-framing line + model guidance for a meal/workout trigger.
 * For meals the guidance is keyed to the *logged meal's* local hour (a late
 * dinner coaches late-eating), not the current wall clock.
 */
export function triggerContext(
  trigger: CoachTrigger,
  now: Date,
  timeZone: string,
  todayLogs: MealLog[],
): TriggerContextBlock {
  const eventDate = new Date(trigger.eventIso);
  const eventTime = Number.isNaN(eventDate.getTime())
    ? ""
    : eventDate.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });

  if (trigger.kind === "meal") {
    const eventHour = hourInZone(eventDate, timeZone);
    const mealType = trigger.mealType ?? "meal";
    let guidance: string;
    if (eventHour >= 21 || eventHour < 5) {
      guidance =
        "This meal was logged LATE (late evening / overnight). Coach on what to avoid when eating late — " +
        "heavy, rich, or spicy foods, alcohol, stacking more food on top of this one, and lying down right after. " +
        "Once the day's targets are met, steer toward a light option or hydration. Frame the advice around THIS late meal.";
    } else if (eventHour >= 15 && eventHour < 17) {
      guidance =
        "This meal was logged mid-afternoon (an early / off-hours meal). Note the timing and coach on how to " +
        "pace the remaining meals so the day's floors/ceilings stay on track.";
    } else {
      guidance =
        "A meal was just logged. Coach on how it fits today's floor/ceiling targets and the single best next move.";
    }
    return { line: `Just logged a ${mealType} at ${eventTime} (local time).`, guidance };
  }

  const workoutType = trigger.workoutType ?? "workout";
  const ateSince = todayLogs.some((l) => {
    const t = new Date(l.timestamp).getTime();
    return Number.isFinite(t) && t >= eventDate.getTime();
  });
  const minsSince = Number.isFinite(eventDate.getTime())
    ? Math.round((now.getTime() - eventDate.getTime()) / 60000)
    : Number.POSITIVE_INFINITY;

  let guidance: string;
  if (minsSince >= 0 && minsSince <= POST_WORKOUT_WINDOW_MIN && !ateSince) {
    guidance =
      "A " + workoutType + " workout was logged recently and they haven't eaten since. Coach on refuelling: " +
      "protein for recovery plus carbs to restore glycogen, suited to the workout type, ideally within ~90 minutes, " +
      "scaled to their remaining calorie/protein headroom.";
  } else {
    guidance =
      "A workout was logged. Coach on post-workout recovery — hydration, protein, and not overcompensating, so " +
      "the week's targets stay on track.";
  }
  return { line: `Just logged a ${workoutType} workout at ${eventTime} (local time).`, guidance };
}

export async function buildCoachContext(args: {
  tz: unknown;
  hour?: number;
  localTime?: string;
  nowIso?: string;
  trigger?: CoachTrigger | null;
}): Promise<CoachContext> {
  const timeZone = resolveTimeZone(args.tz);

  const [goals, allLogs, settings, allWorkouts] = await Promise.all([
    cachedGoals(),
    cachedLogs(),
    cachedSettings(),
    cachedWorkouts(),
  ]);

  // Derive "now" from the client's instant when provided so "today" is never
  // bucketed by the server's own, possibly-skewed clock (H5).
  const now = (() => {
    if (args.nowIso) {
      const d = new Date(args.nowIso);
      if (!Number.isNaN(d.getTime())) return d;
    }
    return new Date();
  })();

  const today = dateKeyInZone(now, timeZone);
  const hour =
    typeof args.hour === "number" &&
    Number.isInteger(args.hour) &&
    args.hour >= 0 &&
    args.hour <= 23
      ? args.hour
      : hourInZone(now, timeZone);
  const localTime =
    args.localTime && args.localTime.trim()
      ? args.localTime
      : now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });

  // `dayKeyForLog`, not `dateKeyInZone` directly: a row whose `timestamp` won't
  // parse would otherwise hand an Invalid Date to Intl, which throws RangeError
  // and takes the whole coach call down. This falls back to the row's `date`.
  const todayLogs = allLogs.filter((l: MealLog) => dayKeyForLog(l, timeZone) === today);
  const todayWorkouts = allWorkouts.filter(
    (w: Workout) => dayKeyForLog(w, timeZone) === today,
  );
  const totals = sumTotals(todayLogs);
  const { label: timeOfDay, guidance } = timeContext(hour);

  // Today is judged against its own targets: tighter Mon–Thu, relaxed Sat–Sun,
  // and a Friday decided from how Mon–Thu went. Without this the coach would
  // quote the base numbers and contradict what the dashboard shows.
  const plan = weekPlanForDay({
    dayKey: today,
    base: goals,
    policy: settings.weekSplit,
    logs: allLogs,
    tz: timeZone,
  });
  const dayGoals = plan.goals;

  const eatenSummary =
    todayLogs.length === 0
      ? "Nothing logged yet today."
      : todayLogs
          .slice()
          .sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1))
          .map((l) => `- ${l.meal_type}: ${l.description} (${l.calories} kcal)`)
          .join("\n");

  const goalSummary = MACROS.map((m) => {
    const consumed = Math.round(totals[m.key]);
    const r = dayGoals[m.key];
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

  const cw = currentWeekStart(now, timeZone);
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

  const workoutSummary =
    todayWorkouts.length === 0
      ? "No workout logged today."
      : todayWorkouts
          .slice()
          .sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1))
          .map((w) => {
            const t = new Date(w.timestamp).toLocaleTimeString("en-US", {
              hour: "numeric",
              minute: "2-digit",
              timeZone,
            });
            return `- ${w.type}${w.note ? ` (${w.note})` : ""} at ${t}`;
          })
          .join("\n");

  const planLine = plan.label
    ? `${plan.label} — ${plan.caption} The weekly calorie budget is unchanged either way: ` +
      `weekdays are tightened by exactly what the weekend is given, so today's targets below ` +
      `ARE the right ones to coach against. Do not quote a different daily number.`
    : "no weekday/weekend split — one goal set applies every day.";

  const contextText =
    `Local time: ${localTime || `${hour}:00`} (${timeOfDay}).\n` +
    `Time guidance: ${guidance}\n` +
    `Current weekly focus: ${focusLine}\n` +
    `Week plan: ${planLine}\n\n` +
    `Today vs. goals (floor/ceiling):\n${goalSummary}\n\n` +
    `This week's pacing:\n${pacingSummary}\n\n` +
    `Workouts today:\n${workoutSummary}\n\n` +
    `Already eaten today:\n${eatenSummary}`;

  const caloriesEval = evaluateGoal(Math.round(totals.calories), dayGoals.calories);
  const proteinEval = evaluateGoal(Math.round(totals.protein_g), dayGoals.protein_g);
  const remaining = {
    calories: caloriesEval.hasMax
      ? Math.round(dayGoals.calories.max - totals.calories)
      : caloriesEval.hasMin
        ? Math.round(dayGoals.calories.min - totals.calories)
        : 0,
    protein_g: proteinEval.toFloor,
  };

  const triggerBlock =
    args.trigger && Number.isFinite(new Date(args.trigger.eventIso).getTime())
      ? triggerContext(args.trigger, now, timeZone, todayLogs)
      : null;

  return { contextText, remaining, timeOfDay, trigger: triggerBlock };
}