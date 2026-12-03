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