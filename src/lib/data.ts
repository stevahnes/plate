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
import {
  DEFAULT_GOALS,
  type Goals,
  type MealLog,
  type SavedFood,
  type WeeklyFocusMetric,
  type WeeklyReview,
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
    return { logs: [], goals: DEFAULT_GOALS, configured: false, error: null };
  }
  try {
    const [logs, goals] = await Promise.all([cachedLogs(), cachedGoals()]);
    return { logs, goals, configured: true, error: null };
  } catch (err) {
    console.error("loadData failed", err);
    return { logs: [], goals: DEFAULT_GOALS, configured: true, error: toErrorMessage(err) };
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
  configured: boolean;
  error: string | null;
}

/** Cached goals only — for pages that don't need logs (e.g. the goals form). */
export async function loadGoals(): Promise<LoadedGoals> {
  if (!isSheetsConfigured()) return { goals: DEFAULT_GOALS, configured: false, error: null };
  try {
    return { goals: await cachedGoals(), configured: true, error: null };
  } catch (err) {
    console.error("loadGoals failed", err);
    return { goals: DEFAULT_GOALS, configured: true, error: toErrorMessage(err) };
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
}

/** The live weekly plan (the active focus), with safe defaults. */
export async function loadSettings(): Promise<LoadedSettings> {
  if (!isSheetsConfigured()) {
    return { activeFocus: null };
  }
  try {
    const s = await cachedSettings();
    return {
      activeFocus: s.activeFocus,
    };
  } catch (err) {
    console.error("loadSettings failed", err);
    return { activeFocus: null };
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
