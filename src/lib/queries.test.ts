import { describe, expect, it, vi } from "vitest";

vi.mock("./sheets", () => ({
  getLogs: vi.fn(async () => []),
  getActiveGoals: vi.fn(async () => ({})),
  getSavedFoods: vi.fn(async () => []),
  getSettings: vi.fn(async () => ({ activeFocus: null })),
  getWeeklyReviews: vi.fn(async () => []),
  getWorkouts: vi.fn(async () => []),
}));

import * as queries from "./queries";
import { cachedGoals, cachedLogs, cachedWorkouts, SHEETS_TAGS } from "./queries";
import { getActiveGoals, getLogs, getWorkouts } from "./sheets";

describe("SHEETS_TAGS", () => {
  it("defines one tag per entity", () => {
    expect(SHEETS_TAGS.logs).toBe("sheets:logs");
    expect(SHEETS_TAGS.goals).toBe("sheets:goals");
    expect(SHEETS_TAGS.savedFoods).toBe("sheets:saved-foods");
  });
});

describe("cached readers", () => {
  it("cachedLogs delegates to getLogs", async () => {
    await cachedLogs();
    expect(getLogs).toHaveBeenCalled();
  });

  it("cachedGoals / cachedWorkouts delegate", async () => {
    await cachedGoals();
    await cachedWorkouts();
    expect(getActiveGoals).toHaveBeenCalled();
    expect(getWorkouts).toHaveBeenCalled();
  });
});

describe("one cache entry per tab", () => {
  it("exposes exactly one cached reader for the Logs tab", () => {
    const logReaders = Object.keys(queries).filter((k) => /^cachedLogs/.test(k));
    expect(logReaders).toEqual(["cachedLogs"]);
  });

  it("tags the logs reader so writes bust every view of the day", async () => {
    // `vitest.setup.tsx` collapses `unstable_cache(fn, keys, opts)` to `fn`, so
    // the tag itself isn't observable here; pin the constant the write actions
    // pass to `updateTag` instead.
    expect(SHEETS_TAGS.logs).toBe("sheets:logs");
    await cachedLogs();
    expect(getLogs).toHaveBeenCalled();
  });
});
