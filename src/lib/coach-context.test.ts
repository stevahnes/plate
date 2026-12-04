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
  cachedSettings: vi.fn(async () => ({ activeFocus: null })),
  cachedWorkouts: vi.fn(async () => []),
}));

import { buildCoachContext, resolveTimeZone, timeContext, triggerContext } from "./coach-context";
import { cachedLogs, cachedWorkouts } from "./queries";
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
