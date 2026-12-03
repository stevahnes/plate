import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./sheets", () => ({ isSheetsConfigured: vi.fn(() => false) }));
vi.mock("./queries", () => ({
  cachedLogs: vi.fn(async () => []),
  cachedLogsSince: vi.fn(async () => []),
  cachedGoals: vi.fn(async () => ({ protein_g: { min: 140, max: 0 } })),
  cachedSavedFoods: vi.fn(async () => []),
  cachedSettings: vi.fn(async () => ({ activeFocus: null })),
  cachedWeeklyReviews: vi.fn(async () => []),
  cachedWorkouts: vi.fn(async () => []),
}));

import {
  loadData,
  loadDataSince,
  loadGoals,
  loadHome,
  loadLatestReview,
  loadLogs,
  loadSavedFoods,
  loadSettings,
  loadWeekly,
  loadWorkouts,
} from "./data";
import { isSheetsConfigured } from "./sheets";
import { cachedGoals, cachedLogs } from "./queries";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("unconfigured fast paths", () => {
  it("returns safe defaults when Sheets is not configured", async () => {
    vi.mocked(isSheetsConfigured).mockReturnValue(false);

    expect((await loadData()).configured).toBe(false);
    expect((await loadLogs()).logs).toEqual([]);
    expect((await loadGoals()).goals).toBeTruthy();
    expect((await loadHome()).configured).toBe(false);
    expect((await loadDataSince(30)).configured).toBe(false);
    expect(await loadLatestReview()).toBeNull();
    expect((await loadSettings()).activeFocus).toBeNull();
    expect((await loadWorkouts()).configured).toBe(false);
    expect((await loadSavedFoods()).configured).toBe(false);
    expect((await loadWeekly()).configured).toBe(false);
  });
});

describe("configured success paths", () => {
  it("loadData combines cached logs and goals", async () => {
    vi.mocked(isSheetsConfigured).mockReturnValue(true);
    const res = await loadData();
    expect(res.configured).toBe(true);
    expect(res.error).toBeNull();
    expect(cachedLogs).toHaveBeenCalled();
    expect(cachedGoals).toHaveBeenCalled();
  });

  it("loadHome gathers logs/goals/workouts/review/settings", async () => {
    vi.mocked(isSheetsConfigured).mockReturnValue(true);
    const res = await loadHome();
    expect(res.configured).toBe(true);
    expect(res).toHaveProperty("review");
    expect(res).toHaveProperty("activeFocus");
    expect(res).toHaveProperty("workouts");
  });
});

describe("error paths", () => {
  it("loadData degrades to an error result on read failure", async () => {
    vi.mocked(isSheetsConfigured).mockReturnValue(true);
    vi.mocked(cachedLogs).mockRejectedValueOnce(new Error("boom"));
    const res = await loadData();
    expect(res.logs).toEqual([]);
    expect(res.error).toContain("boom");
    expect(res.configured).toBe(true);
  });
});