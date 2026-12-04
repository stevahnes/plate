import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./sheets", () => ({ isSheetsConfigured: vi.fn(() => false) }));
vi.mock("./queries", () => ({
  cachedLogs: vi.fn(async () => []),
  cachedGoals: vi.fn(async () => ({ protein_g: { min: 140, max: 0 } })),
  cachedSavedFoods: vi.fn(async () => []),
  cachedSettings: vi.fn(async () => ({ activeFocus: null })),
  cachedWeeklyReviews: vi.fn(async () => []),
  cachedWorkouts: vi.fn(async () => []),
}));

import type { MealLog } from "./types";
import { toDateKey } from "./utils";
import {
  HOME_WINDOW_DAYS,
  TRENDS_WINDOW_DAYS,
  loadData,
  loadDataSince,
  logsWithinDays,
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
import {
  cachedGoals,
  cachedLogs,
  cachedSavedFoods,
  cachedSettings,
  cachedWeeklyReviews,
  cachedWorkouts,
} from "./queries";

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

  it("loadWeekly combines goals and reviews", async () => {
    vi.mocked(isSheetsConfigured).mockReturnValue(true);
    vi.mocked(cachedGoals).mockResolvedValue({ protein_g: { min: 140, max: 0 } } as never);
    vi.mocked(cachedWeeklyReviews).mockResolvedValue([
      { id: "r1", week_start: "2026-11-30" },
    ] as never);
    const res = await loadWeekly();
    expect(res.configured).toBe(true);
    expect(res.reviews).toHaveLength(1);
    expect(res.error).toBeNull();
  });

  it("loadSettings returns the active focus", async () => {
    vi.mocked(isSheetsConfigured).mockReturnValue(true);
    vi.mocked(cachedSettings).mockResolvedValue({
      activeFocus: { type: "none", target: 0, direction: "around", unit: "", label: "" },
    } as never);
    const res = await loadSettings();
    expect(res.activeFocus?.type).toBe("none");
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

  it("degrades each narrow loader on read failure", async () => {
    vi.mocked(isSheetsConfigured).mockReturnValue(true);

    vi.mocked(cachedLogs).mockRejectedValueOnce(new Error("x"));
    expect((await loadLogs()).error).toContain("x");

    vi.mocked(cachedGoals).mockRejectedValueOnce(new Error("x"));
    expect((await loadGoals()).error).toContain("x");

    vi.mocked(cachedSavedFoods).mockRejectedValueOnce(new Error("x"));
    expect((await loadSavedFoods()).error).toContain("x");

    vi.mocked(cachedWorkouts).mockRejectedValueOnce(new Error("x"));
    expect((await loadWorkouts()).error).toContain("x");
  });

  it("degraded weekly/settings/review loaders return safe defaults", async () => {
    vi.mocked(isSheetsConfigured).mockReturnValue(true);

    vi.mocked(cachedWeeklyReviews).mockRejectedValueOnce(new Error("x"));
    expect((await loadWeekly()).error).toContain("x");

    vi.mocked(cachedWeeklyReviews).mockRejectedValueOnce(new Error("x"));
    expect(await loadLatestReview()).toBeNull();

    vi.mocked(cachedSettings).mockRejectedValueOnce(new Error("x"));
    expect((await loadSettings()).activeFocus).toBeNull();
  });

  it("degraded windowed loaders return safe defaults", async () => {
    vi.mocked(isSheetsConfigured).mockReturnValue(true);

    vi.mocked(cachedLogs).mockRejectedValueOnce(new Error("x"));
    const since = await loadDataSince(30);
    expect(since.error).toContain("x");
    expect(since.logs).toEqual([]);

    vi.mocked(cachedLogs).mockRejectedValueOnce(new Error("x"));
    expect((await loadHome()).error).toContain("x");
  });
});

/* ------------------------------------------------------------------ */
/* Home: one read per tab, and a failed read must not look like an      */
/* empty day. See src/lib/data.ts §loadHome.                            */
/* ------------------------------------------------------------------ */

function log(overrides: Partial<MealLog> = {}): MealLog {
  return {
    id: "l1",
    timestamp: new Date().toISOString(),
    date: toDateKey(),
    meal_type: "Lunch",
    description: "Chicken rice",
    calories: 620,
    protein_g: 35,
    carbs_g: 70,
    fats_g: 18,
    cholesterol_mg: 80,
    location: "Hawker",
    fibre_g: 4,
    ...overrides,
  };
}

/** A log `n` local days back, bucketed by its `date` column as well. */
function logDaysAgo(n: number, id = `l-${n}`): MealLog {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return log({ id, timestamp: d.toISOString(), date: toDateKey(d) });
}

describe("logsWithinDays", () => {
  // G2 — the window moved from raw epoch ms to calendar-day keys, which is
  // exactly where an off-by-one would hide. Pin both ends.
  it("keeps today and the day exactly `days` back, drops older", () => {
    const logs = [
      logDaysAgo(0, "today"),
      logDaysAgo(10, "boundary"),
      logDaysAgo(40, "ancient"),
    ];
    const kept = logsWithinDays(logs, 10).map((l) => l.id);
    expect(kept).toContain("today");
    expect(kept).toContain("boundary");
    expect(kept).not.toContain("ancient");
  });

  // R4 — the bug this replaces: the old epoch filter dropped rows whose
  // `timestamp` wouldn't parse, so they showed on /log but never reached Home.
  it("keeps a row with an unparseable timestamp but an in-window date", () => {
    const kept = logsWithinDays(
      [log({ id: "hand-edited", timestamp: "not-a-date", date: toDateKey() })],
      HOME_WINDOW_DAYS,
    );
    expect(kept.map((l) => l.id)).toEqual(["hand-edited"]);
  });

  it("drops a row that can't be placed on any day at all", () => {
    expect(logsWithinDays([log({ timestamp: "", date: "" })], HOME_WINDOW_DAYS)).toEqual([]);
  });
});

describe("loadHome resilience", () => {
  beforeEach(() => {
    vi.mocked(isSheetsConfigured).mockReturnValue(true);
    vi.mocked(cachedLogs).mockResolvedValue([log()]);
  });

  // R1 — the suspected cause. `Promise.all` used to discard the logs whenever
  // any one of the five reads rejected, rendering the day as empty.
  it.each([
    ["workouts", cachedWorkouts],
    ["weekly reviews", cachedWeeklyReviews],
    ["settings", cachedSettings],
  ])("still returns the day when the %s read fails", async (_label, mock) => {
    vi.mocked(mock).mockRejectedValueOnce(new Error("transient"));

    const res = await loadHome();

    expect(res.logs).toHaveLength(1);
    expect(res.goals).toBeTruthy();
    expect(res.logsUnavailable).toBe(false);
    expect(res.error).toBeNull();
  });

  it("falls back per source rather than wholesale", async () => {
    vi.mocked(cachedWorkouts).mockRejectedValueOnce(new Error("transient"));
    vi.mocked(cachedWeeklyReviews).mockRejectedValueOnce(new Error("transient"));

    const res = await loadHome();

    expect(res.logs).toHaveLength(1);
    expect(res.workouts).toEqual([]);
    expect(res.review).toBeNull();
  });

  // R2 — a failed logs read must be reported, not disguised.
  it("flags logsUnavailable when the logs read fails", async () => {
    vi.mocked(cachedLogs).mockRejectedValueOnce(new Error("boom"));

    const res = await loadHome();

    expect(res.logs).toEqual([]);
    expect(res.logsUnavailable).toBe(true);
    expect(res.error).toContain("boom");
  });

  // G1 — and the converse: a genuinely empty sheet is an empty day, not a
  // failure. This is the regression the logsUnavailable flag could introduce.
  it("does not flag logsUnavailable for a genuinely empty day", async () => {
    vi.mocked(cachedLogs).mockResolvedValue([]);

    const res = await loadHome();

    expect(res.logs).toEqual([]);
    expect(res.logsUnavailable).toBe(false);
    expect(res.error).toBeNull();
  });

  it("reports a failed goals read but keeps the logs", async () => {
    vi.mocked(cachedGoals).mockRejectedValueOnce(new Error("goals gone"));

    const res = await loadHome();

    expect(res.logs).toHaveLength(1);
    expect(res.goals).toBeTruthy();
    expect(res.error).toContain("goals gone");
    expect(res.logsUnavailable).toBe(false);
  });

  // R3 — one Sheets read of the Logs tab, windowed in memory afterwards.
  it("reads the Logs tab once and windows it in memory", async () => {
    vi.mocked(cachedLogs).mockResolvedValue([log({ id: "recent" }), logDaysAgo(40, "ancient")]);

    const res = await loadHome();

    expect(cachedLogs).toHaveBeenCalledTimes(1);
    expect(res.logs.map((l) => l.id)).toEqual(["recent"]);
  });

  // G4 — allSettled must not swallow the unconfigured short-circuit.
  it("attempts no reads at all when Sheets is unconfigured", async () => {
    vi.mocked(isSheetsConfigured).mockReturnValue(false);

    const res = await loadHome();

    expect(res.configured).toBe(false);
    expect(res.logsUnavailable).toBe(false);
    expect(cachedLogs).not.toHaveBeenCalled();
    expect(cachedWorkouts).not.toHaveBeenCalled();
  });
});

// G3 — trends lost its own 35-day cache entry; it now shares Home's read, so
// its 30-day range must still have a full month of data available.
describe("loadDataSince", () => {
  it("still yields at least 30 local days for the trends range", async () => {
    vi.mocked(isSheetsConfigured).mockReturnValue(true);
    vi.mocked(cachedLogs).mockResolvedValue(
      Array.from({ length: 40 }, (_, i) => logDaysAgo(i)),
    );

    const res = await loadDataSince(TRENDS_WINDOW_DAYS);

    const days = new Set(res.logs.map((l) => l.date));
    expect(days.size).toBeGreaterThanOrEqual(30);
  });
});
