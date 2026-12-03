import type { MealLog, MealType, Workout } from "./types";

/*
 * Day-stage engine. Classifies where the user is in their day from the local time
 * plus which main meals they've logged today and any recent workout. Pure — the
 * caller passes `now` and arrays already filtered to today (see `logsOnLocalDay`).
 * Used by the Home "Today" view to pick a stage headline and to key the per-
 * milestone coaching cache.
 */

export type DayStageId =
  | "start"
  | "after_breakfast"
  | "before_lunch"
  | "after_lunch"
  | "before_dinner"
  | "after_dinner"
  | "winding_down"
  | "post_workout";

export interface DayStage {
  id: DayStageId;
  /** Short human label, e.g. "Before lunch". */
  label: string;
  /** The next main meal to anticipate, when relevant. */
  nextMeal?: MealType;
}

/** How long after a workout we treat the user as "needing to refuel". */
const POST_WORKOUT_WINDOW_MIN = 90;

function ms(timestamp: string): number {
  const t = new Date(timestamp).getTime();
  return Number.isFinite(t) ? t : NaN;
}

/** The current day stage given today's logs + workouts and the current instant. */
export function currentStage(
  now: Date,
  todaysLogs: MealLog[],
  todaysWorkouts: Workout[],
): DayStage {
  const hour = now.getHours();
  const has = (t: MealType) => todaysLogs.some((l) => l.meal_type === t);

  // Post-workout takes priority: a workout logged within the window that the user
  // hasn't eaten anything after yet → nudge a refuel.
  const workoutTimes = todaysWorkouts.map((w) => ms(w.timestamp)).filter((t) => !Number.isNaN(t));
  const lastWorkout = workoutTimes.length ? Math.max(...workoutTimes) : null;
  if (lastWorkout != null) {
    const minsSince = (now.getTime() - lastWorkout) / 60000;
    const ateSince = todaysLogs.some((l) => {
      const t = ms(l.timestamp);
      return !Number.isNaN(t) && t >= lastWorkout;
    });
    if (minsSince >= 0 && minsSince <= POST_WORKOUT_WINDOW_MIN && !ateSince) {
      return { id: "post_workout", label: "Post-workout" };
    }
  }

  if (hour < 5) return { id: "winding_down", label: "Overnight" };
  if (hour >= 21) return { id: "winding_down", label: "Winding down" };

  if (hour < 11) {
    return has("Breakfast")
      ? { id: "after_breakfast", label: "After breakfast", nextMeal: "Lunch" }
      : { id: "start", label: "Start of day", nextMeal: "Breakfast" };
  }
  if (hour < 17) {
    return has("Lunch")
      ? { id: "after_lunch", label: "After lunch", nextMeal: "Dinner" }
      : { id: "before_lunch", label: "Before lunch", nextMeal: "Lunch" };
  }
  // 17:00–21:00
  return has("Dinner")
    ? { id: "after_dinner", label: "After dinner" }
    : { id: "before_dinner", label: "Before dinner", nextMeal: "Dinner" };
}

/**
 * A stable key for the current "situation" — the signals that should trigger a
 * fresh coaching nudge. Bumps only on real events (a meal or workout logged),
 * never on the clock, so the nudge fires once per meaningful change.
 */
export function situationKey(
  dateKey: string,
  mealCount: number,
  lastMealId: string,
  workoutCount: number,
  lastWorkoutId: string,
): string {
  return `${dateKey}:${mealCount}:${lastMealId}:${workoutCount}:${lastWorkoutId}`;
}
