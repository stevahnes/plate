import { describe, expect, it, vi } from "vitest";

vi.mock("./sheets", () => ({
  getLogs: vi.fn(async () => []),
  getLogsSince: vi.fn(async () => []),
  getActiveGoals: vi.fn(async () => ({})),
  getSavedFoods: vi.fn(async () => []),
  getSettings: vi.fn(async () => ({ activeFocus: null })),
  getWeeklyReviews: vi.fn(async () => []),
  getWorkouts: vi.fn(async () => []),
}));

import { cachedGoals, cachedLogs, cachedLogsSince, cachedWorkouts, SHEETS_TAGS } from "./queries";
import { getActiveGoals, getLogs, getLogsSince, getWorkouts } from "./sheets";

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

  it("cachedLogsSince passes the window through", async () => {
    await cachedLogsSince(30);
    expect(getLogsSince).toHaveBeenCalledWith(30);
  });

  it("cachedGoals / cachedWorkouts delegate", async () => {
    await cachedGoals();
    await cachedWorkouts();
    expect(getActiveGoals).toHaveBeenCalled();
    expect(getWorkouts).toHaveBeenCalled();
  });
});