import "server-only";
import { isSheetsConfigured } from "./sheets";
import {
  cachedGoals,
  cachedLogs,
  cachedSavedFoods,
  cachedSettings,
  cachedWeeklyReviews,
  cachedWorkouts,
} from "./queries";
import { addDaysKey, dayKeyForLog } from "./weekly";
import { toDateKey } from "./utils";
import {
  DEFAULT_GOALS,
  DEFAULT_WEEK_SPLIT,
  type Goals,
  type MealLog,
  type SavedFood,
  type WeeklyFocusMetric,
  type WeeklyReview,
  type WeekSplitPolicy,
  type Workout,
} from "./types";

function toErrorMessage(err: unknown): string {
  return err instanceof Error
    ? err.message
    : "Failed to read from Google Sheets. Check your credentials and sharing settings.";
}

export interface LoadedData {
  logs: MealLog[];
  goals: Goals;
  /** The weekday/weekend split policy — `enabled: false` means base goals apply. */
  weekSplit: WeekSplitPolicy;
  configured: boolean;
  error: string | null;
}

/**
 * Loads logs + goals (cached), catching any Sheets API errors so pages always
 * render. Returns a `configured` flag and an optional `error` for UI banners.
 * Prefer the narrower `loadLogs`/`loadGoals` below when a page only needs one.
 */
export async function loadData(): Promise<LoadedData> {
  if (!isSheetsConfigured()) {
    return {
      logs: [],
      goals: DEFAULT_GOALS,
      weekSplit: DEFAULT_WEEK_SPLIT,
      configured: false,
      error: null,
    };
  }
  try {
    const [logs, goals, settings] = await Promise.all([
      cachedLogs(),
      cachedGoals(),
      cachedSettings(),
    ]);
    return { logs, goals, weekSplit: settings.weekSplit, configured: true, error: null };
  } catch (err) {
    console.error("loadData failed", err);
    return {
      logs: [],
      goals: DEFAULT_GOALS,
      weekSplit: DEFAULT_WEEK_SPLIT,
      configured: true,
      error: toErrorMessage(err),
    };
  }
}

export interface LoadedLogs {
  logs: MealLog[];
  configured: boolean;
  error: string | null;
}

/** Cached logs only — for pages that don't need goals (e.g. the daily log). */
export async function loadLogs(): Promise<LoadedLogs> {
  if (!isSheetsConfigured()) return { logs: [], configured: false, error: null };
  try {
    return { logs: await cachedLogs(), configured: true, error: null };
  } catch (err) {
    console.error("loadLogs failed", err);
    return { logs: [], configured: true, error: toErrorMessage(err) };
  }
}

export interface LoadedGoals {
  goals: Goals;
  weekSplit: WeekSplitPolicy;
  configured: boolean;
  error: string | null;
}

/** Cached goals only — for pages that don't need logs (e.g. the goals form). */
export async function loadGoals(): Promise<LoadedGoals> {
  if (!isSheetsConfigured()) {
    return { goals: DEFAULT_GOALS, weekSplit: DEFAULT_WEEK_SPLIT, configured: false, error: null };
  }
  try {
    const [goals, settings] = await Promise.all([cachedGoals(), cachedSettings()]);
    return { goals, weekSplit: settings.weekSplit, configured: true, error: null };
  } catch (err) {
    console.error("loadGoals failed", err);
    return {
      goals: DEFAULT_GOALS,
      weekSplit: DEFAULT_WEEK_SPLIT,
      configured: true,
      error: toErrorMessage(err),
    };
  }
}

export interface LoadedWeekly {
  goals: Goals;
  reviews: WeeklyReview[];
  configured: boolean;
  error: string | null;
}

/** Cached goals + weekly reviews (in parallel) for the Weekly tab. */
export async function loadWeekly(): Promise<LoadedWeekly> {
  if (!isSheetsConfigured()) {
    return { goals: DEFAULT_GOALS, reviews: [], configured: false, error: null };
  }
  try {
    const [goals, reviews] = await Promise.all([cachedGoals(), cachedWeeklyReviews()]);
    return { goals, reviews, configured: true, error: null };
  } catch (err) {
    console.error("loadWeekly failed", err);
    return { goals: DEFAULT_GOALS, reviews: [], configured: true, error: toErrorMessage(err) };
  }
}

export interface LoadedSavedFoods {
  foods: SavedFood[];
  configured: boolean;
  error: string | null;
}

/** Cached saved foods for the Frequent-foods and logger flows. */
export async function loadSavedFoods(): Promise<LoadedSavedFoods> {
  if (!isSheetsConfigured()) return { foods: [], configured: false, error: null };
  try {
    return { foods: await cachedSavedFoods(), configured: true, error: null };
  } catch (err) {
    console.error("loadSavedFoods failed", err);
    return { foods: [], configured: true, error: toErrorMessage(err) };
  }
}

/** The latest weekly review (for the dashboard focus widget), or null. */
export async function loadLatestReview(): Promise<WeeklyReview | null> {
  if (!isSheetsConfigured()) return null;
  try {
    return (await cachedWeeklyReviews())[0] ?? null;
  } catch (err) {
    console.error("loadLatestReview failed", err);
    return null;
  }
}

export interface LoadedSettings {
  /** The live tracked focus, or null if none set yet (caller falls back to the latest review). */
  activeFocus: WeeklyFocusMetric | null;
  weekSplit: WeekSplitPolicy;
}

/** The live weekly plan (focus + split policy), with safe defaults. */
export async function loadSettings(): Promise<LoadedSettings> {
  if (!isSheetsConfigured()) {
    return { activeFocus: null, weekSplit: DEFAULT_WEEK_SPLIT };
  }
  try {
    const s = await cachedSettings();
    return {
      activeFocus: s.activeFocus,
      weekSplit: s.weekSplit,
    };
  } catch (err) {
    console.error("loadSettings failed", err);
    return { activeFocus: null, weekSplit: DEFAULT_WEEK_SPLIT };
  }
}

export interface LoadedWorkouts {
  workouts: Workout[];
  configured: boolean;
  error: string | null;
}

/** Cached workouts (the activity signal feeding the coach). */
export async function loadWorkouts(): Promise<LoadedWorkouts> {
  if (!isSheetsConfigured()) return { workouts: [], configured: false, error: null };
  try {
    return { workouts: await cachedWorkouts(), configured: true, error: null };
  } catch (err) {
    console.error("loadWorkouts failed", err);
    return { workouts: [], configured: true, error: toErrorMessage(err) };
  }
}

/**
 * Local-day windows (in days) for pages that don't need the full history. The
 * whole app reads the Logs tab through the single `cachedLogs` entry; these
 * windows are applied in memory afterwards, purely to trim what gets serialized
 * to the client. Reading the tab through a second cache key instead would mean a
 * second Sheets round-trip and a second TTL, letting two views of the same day
 * disagree with each other.
 */
export const HOME_WINDOW_DAYS = 10;
export const TRENDS_WINDOW_DAYS = 35;

/**
 * The logs falling in the last `days` local days, inclusive of both today and
 * the day exactly `days` back.
 *
 * Bucketing goes through `dayKeyForLog`, which falls back to the row's stored
 * `date` column when its `timestamp` won't parse — the same fallback every other
 * day view uses, so a hand-edited row stays visible here too. Day keys are
 * `YYYY-MM-DD`, so a lexicographic compare is already chronological.
 */
export function logsWithinDays(logs: MealLog[], days: number): MealLog[] {
  const cutoff = addDaysKey(toDateKey(), -days);
  return logs.filter((l) => {
    const key = dayKeyForLog(l);
    return key !== "" && key >= cutoff;
  });
}

/** Windowed logs + goals for pages that don't need the full history (e.g. trends). */
export async function loadDataSince(days: number): Promise<LoadedData> {
  const { logs, goals, weekSplit, configured, error } = await loadData();
  return { logs: logsWithinDays(logs, days), goals, weekSplit, configured, error };
}

export interface LoadedHome {
  logs: MealLog[];
  goals: Goals;
  weekSplit: WeekSplitPolicy;
  workouts: Workout[];
  review: WeeklyReview | null;
  activeFocus: WeeklyFocusMetric | null;
  configured: boolean;
  /**
   * The logs read failed, so `logs` is empty for want of data rather than
   * because the day is empty. The Today view must say so instead of claiming
   * nothing was logged.
   */
  logsUnavailable: boolean;
  error: string | null;
}

/** Unwraps one settled read, logging and falling back without failing the rest. */
function settled<T>(
  result: PromiseSettledResult<T>,
  fallback: T,
  label: string,
): { value: T; error: string | null } {
  if (result.status === "fulfilled") return { value: result.value, error: null };
  console.error(`loadHome: ${label} read failed`, result.reason);
  return { value: fallback, error: toErrorMessage(result.reason) };
}

/**
 * Everything the Home page needs in one parse — logs (windowed) plus goals,
 * workouts, the latest review, and the live focus.
 *
 * Deliberately `allSettled`, not `all`: these are five independent reads behind
 * one call, and `all` rejects on the first failure, so a hiccup reading workouts
 * or the weekly review used to discard the logs too and render the day as empty.
 * Each source now falls back on its own.
 */
export async function loadHome(): Promise<LoadedHome> {
  if (!isSheetsConfigured()) {
    return {
      logs: [],
      goals: DEFAULT_GOALS,
      weekSplit: DEFAULT_WEEK_SPLIT,
      workouts: [],
      review: null,
      activeFocus: null,
      configured: false,
      logsUnavailable: false,
      error: null,
    };
  }

  const [logsResult, goalsResult, workoutsResult, reviewsResult, settingsResult] =
    await Promise.allSettled([
      cachedLogs(),
      cachedGoals(),
      cachedWorkouts(),
      cachedWeeklyReviews(),
      cachedSettings(),
    ]);

  const logs = settled<MealLog[]>(logsResult, [], "logs");
  const goals = settled<Goals>(goalsResult, DEFAULT_GOALS, "goals");
  const workouts = settled<Workout[]>(workoutsResult, [], "workouts");
  const reviews = settled<WeeklyReview[]>(reviewsResult, [], "weekly reviews");
  const settings = settled<{
    activeFocus: WeeklyFocusMetric | null;
    weekSplit: WeekSplitPolicy;
  }>(settingsResult, { activeFocus: null, weekSplit: DEFAULT_WEEK_SPLIT }, "settings");

  return {
    logs: logsWithinDays(logs.value, HOME_WINDOW_DAYS),
    goals: goals.value,
    weekSplit: settings.value.weekSplit,
    workouts: workouts.value,
    review: reviews.value[0] ?? null,
    activeFocus: settings.value.activeFocus,
    configured: true,
    logsUnavailable: logs.error !== null,
    // Only the two reads the dashboard can't do without are worth a banner; a
    // missing review, focus or workout list degrades quietly.
    error: logs.error ?? goals.error,
  };
}
