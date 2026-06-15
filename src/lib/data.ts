import "server-only";
import { getActiveGoals, getLogs, isSheetsConfigured } from "./sheets";
import { DEFAULT_GOALS, type Goals, type MealLog } from "./types";

export interface LoadedData {
  logs: MealLog[];
  goals: Goals;
  configured: boolean;
  error: string | null;
}

/**
 * Loads logs + goals, catching any Sheets API errors so pages always render.
 * Returns a `configured` flag and an optional `error` for UI banners.
 */
export async function loadData(): Promise<LoadedData> {
  const configured = isSheetsConfigured();
  if (!configured) {
    return { logs: [], goals: DEFAULT_GOALS, configured: false, error: null };
  }

  try {
    const [logs, goals] = await Promise.all([getLogs(), getActiveGoals()]);
    return { logs, goals, configured: true, error: null };
  } catch (err) {
    console.error("loadData failed", err);
    return {
      logs: [],
      goals: DEFAULT_GOALS,
      configured: true,
      error:
        err instanceof Error
          ? err.message
          : "Failed to read from Google Sheets. Check your credentials and sharing settings.",
    };
  }
}
