import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./queries", () => ({
  cachedGoals: vi.fn(async () => ({
    timestamp: "",
    calories: { min: 1800, max: 2200 },
    protein_g: { min: 140, max: 0 },
    carbs_g: { min: 0, max: 250 },
    fats_g: { min: 0, max: 70 },
    cholesterol_mg: { min: 0, max: 300 },
    fibre_g: { min: 30, max: 0 },
  })),
  cachedLogs: vi.fn(async () => [
    {
      id: "l1", timestamp: "2026-12-03T13:00:00Z", date: "2026-12-03", meal_type: "Lunch",
      description: "Chicken salad", calories: 500, protein_g: 30, carbs_g: 40, fats_g: 20,
      cholesterol_mg: 50, fibre_g: 5, location: "",
    },
  ]),
  cachedSettings: vi.fn(async () => ({
    activeFocus: null,
    weekSplit: {
      enabled: false,
      weekendBoostPct: 20,
      calorieThresholdPct: 100,
      proteinThresholdPct: 95,
      minLoggedDays: 4,
    },
  })),
  cachedWorkouts: vi.fn(async () => []),
}));

import { buildCoachContext, resolveTimeZone, timeContext, triggerContext } from "./coach-context";
import { cachedGoals, cachedLogs, cachedSettings, cachedWorkouts } from "./queries";
import type { MealLog, Workout } from "./types";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("timeContext", () => {
  it("maps every hour band to a label", () => {
    expect(timeContext(6).label).toBe("morning");
    expect(timeContext(12).label).toBe("midday");
    expect(timeContext(16).label).toBe("afternoon");
    expect(timeContext(18).label).toBe("evening");
    expect(timeContext(22).label).toBe("late evening");
    expect(timeContext(0).label).toBe("overnight");
  });

  it("warns against heavy meals late", () => {
    expect(timeContext(22).guidance).toContain("Do NOT recommend a full meal");
  });
});

describe("resolveTimeZone", () => {
  it("passes through valid zones and falls back on invalid ones", () => {
    expect(resolveTimeZone("UTC")).toBe("UTC");
    expect(resolveTimeZone("America/New_York")).toBe("America/New_York");
    expect(resolveTimeZone("Not/AZone")).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(resolveTimeZone("")).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });
});

describe("triggerContext", () => {
  const now = new Date("2026-12-03T22:00:00Z");

  it("coaches late eating for a late meal", () => {
    const block = triggerContext(
      { kind: "meal", eventIso: "2026-12-03T22:30:00Z", mealType: "Dinner" },
      now,
      "UTC",
      [],
    );
    expect(block.guidance).toContain("LATE");
    expect(block.line).toContain("Dinner");
  });

  it("coaches off-hours timing for a mid-afternoon meal", () => {
    const block = triggerContext(
      { kind: "meal", eventIso: "2026-12-03T16:00:00Z", mealType: "Lunch" },
      now,
      "UTC",
      [],
    );
    expect(block.guidance).toContain("early");
  });

  it("coaches refuelling for a recent workout with no food since", () => {
    const block = triggerContext(
      { kind: "workout", eventIso: "2026-12-03T21:40:00Z", workoutType: "Strength" },
      now,
      "UTC",
      [],
    );
    expect(block.guidance).toContain("refuelling");
  });
});

describe("buildCoachContext", () => {
  it("builds a grounded context block with an event trigger", async () => {
    const ctx = await buildCoachContext({
      tz: "UTC",
      nowIso: "2026-12-03T12:00:00Z",
      trigger: { kind: "meal", eventIso: "2026-12-03T22:00:00Z", mealType: "Dinner" },
    });
    expect(ctx.contextText).toContain("Already eaten today");
    expect(ctx.contextText).toContain("Chicken salad");
    expect(ctx.remaining.calories).toBe(1700);
    expect(ctx.remaining.protein_g).toBe(110);
    expect(ctx.trigger?.line).toContain("Dinner");
  });

  it("defaults trigger to null when not provided", async () => {
    const ctx = await buildCoachContext({ tz: "UTC", nowIso: "2026-12-03T12:00:00Z" });
    expect(ctx.trigger).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Malformed rows must not take the coach down. `dateKeyInZone` hands an */
/* Invalid Date straight to Intl, which throws RangeError — so bucketing  */
/* goes through the NaN-safe `dayKeyForLog` instead.                     */
/* ------------------------------------------------------------------ */

const GOOD_LOG: MealLog = {
  id: "l1", timestamp: "2026-12-03T13:00:00Z", date: "2026-12-03", meal_type: "Lunch",
  description: "Chicken salad", calories: 500, protein_g: 30, carbs_g: 40, fats_g: 20,
  cholesterol_mg: 50, fibre_g: 5, location: "",
};

describe("buildCoachContext with unparseable rows", () => {
  // R8 — one hand-edited row used to 500 both the Home nudge and /api/coach.
  it("does not throw when a log row has a malformed timestamp", async () => {
    vi.mocked(cachedLogs).mockResolvedValueOnce([
      GOOD_LOG,
      { ...GOOD_LOG, id: "bad", timestamp: "not-a-date", date: "2026-12-03" },
    ]);

    const ctx = await buildCoachContext({ tz: "UTC", nowIso: "2026-12-03T12:00:00Z" });

    expect(ctx.contextText).toContain("Chicken salad");
  });

  it("does not throw when a workout row has a malformed timestamp", async () => {
    const workout: Workout = {
      id: "w1", timestamp: "nonsense", date: "2026-12-03", type: "Run", note: "",
    };
    vi.mocked(cachedWorkouts).mockResolvedValueOnce([workout]);

    await expect(
      buildCoachContext({ tz: "UTC", nowIso: "2026-12-03T12:00:00Z" }),
    ).resolves.toBeTruthy();
  });

  it("places a malformed-timestamp row on the day its date column names", async () => {
    vi.mocked(cachedLogs).mockResolvedValueOnce([
      { ...GOOD_LOG, id: "bad", description: "Mystery toast", timestamp: "", date: "2026-12-03" },
    ]);

    const ctx = await buildCoachContext({ tz: "UTC", nowIso: "2026-12-03T12:00:00Z" });

    expect(ctx.contextText).toContain("Mystery toast");
  });

  // G6 — the fix must only add NaN safety, not move where well-formed rows land.
  it("buckets well-formed rows exactly as before", async () => {
    const ctx = await buildCoachContext({ tz: "UTC", nowIso: "2026-12-03T12:00:00Z" });
    expect(ctx.contextText).toContain("- Lunch: Chicken salad (500 kcal)");
    expect(ctx.remaining.calories).toBe(1700);
    expect(ctx.remaining.protein_g).toBe(110);

    // …and a row from another day still stays out of "today".
    vi.mocked(cachedLogs).mockResolvedValueOnce([
      { ...GOOD_LOG, id: "yday", timestamp: "2026-12-02T13:00:00Z", date: "2026-12-02" },
    ]);
    const other = await buildCoachContext({ tz: "UTC", nowIso: "2026-12-03T12:00:00Z" });
    expect(other.contextText).toContain("Nothing logged yet today.");
  });
});

describe("triggerContext edge branches", () => {
  const now = new Date("2026-12-03T22:00:00Z");

  it("coaches the next best move for a normal-hour meal", () => {
    const block = triggerContext(
      { kind: "meal", eventIso: "2026-12-03T12:00:00Z", mealType: "Lunch" },
      now,
      "UTC",
      [],
    );
    expect(block.guidance).toContain("best next move");
  });

  it("coaches post-workout recovery when food was logged after the workout", () => {
    const block = triggerContext(
      { kind: "workout", eventIso: "2026-12-03T21:40:00Z", workoutType: "Strength" },
      now,
      "UTC",
      [{ ...GOOD_LOG, timestamp: "2026-12-03T22:00:00Z" }],
    );
    expect(block.guidance).toContain("post-workout recovery");
  });
});

describe("buildCoachContext goal/workout summaries", () => {
  it("falls back to the server clock when no nowIso is provided", async () => {
    const ctx = await buildCoachContext({ tz: "UTC" });
    expect(ctx.contextText).toContain("Local time");
    expect(ctx.contextText).toContain("Already eaten today");
  });

  it("reports 'no goal set' for a macro with no floor or ceiling", async () => {
    vi.mocked(cachedGoals).mockResolvedValueOnce({
      timestamp: "", calories: { min: 1800, max: 2200 }, protein_g: { min: 140, max: 0 },
      carbs_g: { min: 0, max: 250 }, fats_g: { min: 0, max: 70 },
      cholesterol_mg: { min: 0, max: 0 }, fibre_g: { min: 30, max: 0 },
    });
    const ctx = await buildCoachContext({ tz: "UTC", nowIso: "2026-12-03T12:00:00Z" });
    expect(ctx.contextText).toContain("no goal set");
  });

  it("reports OVER ceiling when a log exceeds a macro ceiling", async () => {
    vi.mocked(cachedLogs).mockResolvedValueOnce([{ ...GOOD_LOG, calories: 3000 }]);
    const ctx = await buildCoachContext({ tz: "UTC", nowIso: "2026-12-03T12:00:00Z" });
    expect(ctx.contextText).toContain("OVER ceiling by 800");
  });

  it("sorts today's workouts chronologically", async () => {
    vi.mocked(cachedWorkouts).mockResolvedValueOnce([
      { id: "w2", timestamp: "2026-12-03T12:00:00Z", date: "2026-12-03", type: "Run", note: "" },
      { id: "w1", timestamp: "2026-12-03T09:00:00Z", date: "2026-12-03", type: "Yoga", note: "" },
    ]);
    const ctx = await buildCoachContext({ tz: "UTC", nowIso: "2026-12-03T13:00:00Z" });
    expect(ctx.contextText.indexOf("Yoga")).toBeLessThan(ctx.contextText.indexOf("Run"));
  });
});

describe("buildCoachContext under the weekday/weekend split", () => {
  const SPLIT = {
    enabled: true,
    weekendBoostPct: 20,
    calorieThresholdPct: 100,
    proteinThresholdPct: 95,
    minLoggedDays: 4,
  };

  it("says there is no split when it is off", async () => {
    const ctx = await buildCoachContext({ tz: "UTC", nowIso: "2026-12-03T12:00:00Z" });
    expect(ctx.contextText).toContain("Week plan: no weekday/weekend split");
  });

  it("coaches a Saturday against the relaxed ceiling, not the base one", async () => {
    vi.mocked(cachedSettings).mockResolvedValueOnce({
      activeFocus: null,
      weekSplit: SPLIT,
    } as never);
    // 2026-12-12 is a Saturday; the single mocked log is 500 kcal.
    const ctx = await buildCoachContext({ tz: "UTC", nowIso: "2026-12-12T12:00:00Z" });
    expect(ctx.contextText).toContain("Weekend · relaxed");
    expect(ctx.contextText).toContain("ceiling 2497");
    // Headroom is measured against 2,497, not the 2,200 base.
    expect(ctx.remaining.calories).toBe(2497);
  });

  it("coaches a Monday against the tightened ceiling", async () => {
    vi.mocked(cachedSettings).mockResolvedValueOnce({
      activeFocus: null,
      weekSplit: SPLIT,
    } as never);
    // 2026-12-07 is a Monday, with nothing logged that day.
    const ctx = await buildCoachContext({ tz: "UTC", nowIso: "2026-12-07T12:00:00Z" });
    expect(ctx.contextText).toContain("Weekday · strict");
    expect(ctx.contextText).toContain("ceiling 2081");
    expect(ctx.remaining.calories).toBe(2081);
  });

  it("tells the model the weekly budget is unchanged, so it won't quote the base", async () => {
    vi.mocked(cachedSettings).mockResolvedValueOnce({
      activeFocus: null,
      weekSplit: SPLIT,
    } as never);
    const ctx = await buildCoachContext({ tz: "UTC", nowIso: "2026-12-12T12:00:00Z" });
    expect(ctx.contextText).toContain("weekly calorie budget is unchanged");
    expect(ctx.contextText).toContain("Do not quote a different daily number");
  });

  it("explains a Friday verdict in the context block", async () => {
    vi.mocked(cachedSettings).mockResolvedValueOnce({
      activeFocus: null,
      weekSplit: SPLIT,
    } as never);
    // Nothing is logged Mon–Thu of that week, so Friday must stay strict.
    const ctx = await buildCoachContext({ tz: "UTC", nowIso: "2026-12-11T12:00:00Z" });
    expect(ctx.contextText).toContain("Friday · strict");
    expect(ctx.contextText).toContain("Only 0 of Mon–Thu logged");
  });
});
