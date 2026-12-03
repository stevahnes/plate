import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import {
  getActiveGoals,
  getLogs,
  getLogsSince,
  getSavedFoods,
  getSettings,
  getWeeklyReviews,
  getWorkouts,
} from "./sheets";

/**
 * Cache tags for the Sheets-backed data. Reads below are cached under these tags;
 * write actions call `revalidateTag(...)` so a user's own edits show up instantly
 * instead of waiting out the `revalidate` safety window.
 */
export const SHEETS_TAGS = {
  logs: "sheets:logs",
  goals: "sheets:goals",
  savedFoods: "sheets:saved-foods",
  weeklyReviews: "sheets:weekly-reviews",
  settings: "sheets:settings",
  workouts: "sheets:workouts",
} as const;

// A short safety-net TTL — the real freshness guarantee is the per-tag bust on
// write. This just bounds staleness if the sheet is edited outside the app.
const REVALIDATE = 60;

/**
 * Cached Sheets getters. `unstable_cache` persists the result across requests
 * (busted per tag on write); the outer React `cache()` dedupes repeat calls
 * within a single render (e.g. the dashboard reads logs in three widgets), so a
 * cold render still makes at most one round-trip per tab.
 */
export const cachedLogs = cache(
  unstable_cache(getLogs, ["sheets-logs"], {
    tags: [SHEETS_TAGS.logs],
    revalidate: REVALIDATE,
  }),
);

/** Windowed logs (last `days` days of UTC), same tag so writes bust it too. */
export const cachedLogsSince = cache(
  unstable_cache(getLogsSince, ["sheets-logs-since"], {
    tags: [SHEETS_TAGS.logs],
    revalidate: REVALIDATE,
  }),
);

export const cachedGoals = cache(
  unstable_cache(getActiveGoals, ["sheets-goals"], {
    tags: [SHEETS_TAGS.goals],
    revalidate: REVALIDATE,
  }),
);

export const cachedSavedFoods = cache(
  unstable_cache(getSavedFoods, ["sheets-saved-foods"], {
    tags: [SHEETS_TAGS.savedFoods],
    revalidate: REVALIDATE,
  }),
);

export const cachedWeeklyReviews = cache(
  unstable_cache(getWeeklyReviews, ["sheets-weekly-reviews"], {
    tags: [SHEETS_TAGS.weeklyReviews],
    revalidate: REVALIDATE,
  }),
);

export const cachedSettings = cache(
  unstable_cache(getSettings, ["sheets-settings"], {
    tags: [SHEETS_TAGS.settings],
    revalidate: REVALIDATE,
  }),
);

export const cachedWorkouts = cache(
  unstable_cache(getWorkouts, ["sheets-workouts"], {
    tags: [SHEETS_TAGS.workouts],
    revalidate: REVALIDATE,
  }),
);
