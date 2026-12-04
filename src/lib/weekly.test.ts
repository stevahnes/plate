import { describe, expect, it } from "vitest";
import {
  addDaysKey,
  buildWeeklyStats,
  completedWeekStart,
  currentWeekStart,
  dayKey,
  dayKeyForLog,
  evaluateFocusMetric,
  logsInWeek,
  weekDayKeys,
  weekStartOf,
} from "./weekly";
import { DEFAULT_GOALS, type MealLog, type WeeklyFocusMetric } from "./types";

function makeLog(timestamp: string, overrides: Partial<MealLog> = {}): MealLog {
  return {
    id: Math.random().toString(36).slice(2),
    timestamp,
    date: "2026-01-01",
    meal_type: "Snack",
    description: "test",
    calories: 500,
    protein_g: 50,
    carbs_g: 50,
    fats_g: 20,
    cholesterol_mg: 30,
    fibre_g: 10,
    location: "",
    ...overrides,
  };
}

describe("week math", () => {
  it("addDaysKey shifts days across month/year boundaries", () => {
    expect(addDaysKey("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDaysKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysKey("2026-01-01", -1)).toBe("2025-12-31");
  });

  it("weekStartOf returns Monday (Thu, Sun, Mon)", () => {
    expect(weekStartOf("2026-12-03")).toBe("2026-11-30"); // Thursday
    expect(weekStartOf("2026-12-06")).toBe("2026-11-30"); // Sunday
    expect(weekStartOf("2026-11-30")).toBe("2026-11-30"); // Monday
  });

  it("weekDayKeys spans Monday to Sunday", () => {
    const keys = weekDayKeys("2026-11-30");
    expect(keys).toHaveLength(7);
    expect(keys[0]).toBe("2026-11-30");
    expect(keys[6]).toBe("2026-12-06");
  });

  it("currentWeekStart / completedWeekStart use the zone", () => {
    const now = new Date("2026-12-03T12:00:00Z");
    expect(dayKey(now, "UTC")).toBe("2026-12-03");
    expect(currentWeekStart(now, "UTC")).toBe("2026-11-30");
    expect(completedWeekStart(now, "UTC")).toBe("2026-11-23");
  });
});

describe("dayKeyForLog", () => {
  it("uses the zone when provided", () => {
    expect(dayKeyForLog(makeLog("2026-12-03T12:00:00Z"), "UTC")).toBe("2026-12-03");
  });

  it("falls back to the stored date for a bad timestamp", () => {
    expect(dayKeyForLog({ timestamp: "nope", date: "2026-01-02" }, "UTC")).toBe("2026-01-02");
  });
});

describe("logsInWeek", () => {
  it("keeps only logs within the week", () => {
    const logs = [
      makeLog("2026-11-30T12:00:00Z"),
      makeLog("2026-12-03T12:00:00Z"),
      makeLog("2026-12-07T12:00:00Z"), // next Monday — outside
    ];
    expect(logsInWeek(logs, "2026-11-30", "UTC")).toHaveLength(2);
  });
});

describe("buildWeeklyStats", () => {
  it("builds per-day stats, totals, and over-ceiling count", () => {
    const goals = { ...DEFAULT_GOALS, calories: { min: 0, max: 600 } };
    const logs = [
      makeLog("2026-11-30T12:00:00Z", { calories: 500 }),
      makeLog("2026-12-03T12:00:00Z", { calories: 900, protein_g: 100 }),
    ];
    const stats = buildWeeklyStats(logs, "2026-11-30", goals, "UTC");
    expect(stats.days).toHaveLength(7);
    expect(stats.loggedDays).toBe(2);
    expect(stats.totals.calories).toBe(1400);
    expect(stats.daysOverCalorieCeiling).toBe(1);
    expect(stats.averages.protein_g).toBe(75);
  });
});

describe("evaluateFocusMetric", () => {
  it("returns null for a qualitative 'none' focus", () => {
    const metric: WeeklyFocusMetric = { type: "none", target: 0, direction: "around", unit: "", label: "" };
    expect(evaluateFocusMetric(metric, [], "UTC")).toBeNull();
  });

  it("scores an at_least metric as good when met", () => {
    const metric: WeeklyFocusMetric = {
      type: "protein_daily_avg", target: 140, direction: "at_least", unit: "g", label: "Avg protein",
    };
    const logs = [
      makeLog("2026-11-30T12:00:00Z", { protein_g: 100, calories: 400 }),
      makeLog("2026-12-01T12:00:00Z", { protein_g: 180, calories: 400 }),
    ];
    const p = evaluateFocusMetric(metric, logs, "UTC");
    expect(p?.current).toBe(140);
    expect(p?.status).toBe("good");
    expect(p?.caption).toContain("140");
  });

  it("scores an at_least metric as warn within 80%", () => {
    const metric: WeeklyFocusMetric = {
      type: "protein_daily_avg", target: 200, direction: "at_least", unit: "g", label: "Avg protein",
    };
    const logs = [makeLog("2026-11-30T12:00:00Z", { protein_g: 170, calories: 400 })];
    expect(evaluateFocusMetric(metric, logs, "UTC")?.status).toBe("warn");
  });

  it("scores an around metric by drift", () => {
    const metric: WeeklyFocusMetric = {
      type: "calorie_weekly_avg", target: 2000, direction: "around", unit: "kcal", label: "Weekly avg",
    };
    const near = evaluateFocusMetric(metric, [makeLog("2026-11-30T12:00:00Z", { calories: 2000 })], "UTC");
    expect(near?.status).toBe("good");
    const warn = evaluateFocusMetric(metric, [makeLog("2026-11-30T12:00:00Z", { calories: 1800 })], "UTC");
    expect(warn?.status).toBe("warn");
    const bad = evaluateFocusMetric(metric, [makeLog("2026-11-30T12:00:00Z", { calories: 1600 })], "UTC");
    expect(bad?.status).toBe("bad");
  });

  it("averages carbs / fat / cholesterol / fibre per logged day", () => {
    const logs = [
      makeLog("2026-11-30T12:00:00Z", { carbs_g: 100, fats_g: 20, cholesterol_mg: 30, fibre_g: 10 }),
      makeLog("2026-12-01T12:00:00Z", { carbs_g: 200, fats_g: 60, cholesterol_mg: 50, fibre_g: 30 }),
    ];
    const metric = (type: WeeklyFocusMetric["type"]) => ({
      type, target: 1, direction: "around" as const, unit: "g", label: "x",
    });
    expect(evaluateFocusMetric(metric("carbs_daily_avg"), logs, "UTC")?.current).toBe(150);
    expect(evaluateFocusMetric(metric("fat_daily_avg"), logs, "UTC")?.current).toBe(40);
    expect(evaluateFocusMetric(metric("cholesterol_daily_avg"), logs, "UTC")?.current).toBe(40);
    expect(evaluateFocusMetric(metric("fibre_daily_avg"), logs, "UTC")?.current).toBe(20);
  });

  it("scores an at_most metric with warn and bad thresholds", () => {
    const metric: WeeklyFocusMetric = {
      type: "calorie_weekly_avg", target: 2000, direction: "at_most", unit: "kcal", label: "Weekly avg",
    };
    const at = (calories: number) => [makeLog("2026-11-30T12:00:00Z", { calories })];
    expect(evaluateFocusMetric(metric, at(1900), "UTC")?.status).toBe("good");
    expect(evaluateFocusMetric(metric, at(2100), "UTC")?.status).toBe("warn");
    expect(evaluateFocusMetric(metric, at(2500), "UTC")?.status).toBe("bad");
  });
});