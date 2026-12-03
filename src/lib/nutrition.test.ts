import { describe, expect, it } from "vitest";
import { averageTotals, lastNDaysTotals, logsOnLocalDay, scaleFoodMacros, sumTotals } from "./nutrition";
import { EMPTY_TOTALS, type MealLog, type SavedFood } from "./types";
import { toDateKey } from "./utils";

const fullTotals = {
  calories: 100,
  protein_g: 10,
  carbs_g: 20,
  fats_g: 30,
  cholesterol_mg: 40,
  fibre_g: 50,
};

const food: SavedFood = {
  id: "f1",
  name: "Test",
  meal_type: "Snack",
  location: "",
  serving_unit: "g",
  serving_size: 100,
  ...fullTotals,
  usage_count: 0,
  last_used_at: "",
  created_at: "",
};

function makeLog(timestamp: string, overrides: Partial<MealLog> = {}): MealLog {
  return {
    id: Math.random().toString(36).slice(2),
    timestamp,
    date: toDateKey(new Date(timestamp)),
    meal_type: "Snack",
    description: "test",
    ...fullTotals,
    location: "",
    ...overrides,
  };
}

describe("scaleFoodMacros", () => {
  it("scales all macros by amount / serving_size", () => {
    expect(scaleFoodMacros(food, 250)).toEqual({
      calories: 250,
      protein_g: 25,
      carbs_g: 50,
      fats_g: 75,
      cholesterol_mg: 100,
      fibre_g: 125,
    });
  });

  it("returns zeroes when serving_size is zero", () => {
    expect(scaleFoodMacros({ ...food, serving_size: 0 }, 100)).toEqual({ ...EMPTY_TOTALS });
  });
});

describe("logsOnLocalDay", () => {
  it("keeps only logs whose local day matches", () => {
    const day = new Date(2026, 5, 15, 12, 0);
    const same = makeLog(day.toISOString());
    const other = makeLog(new Date(2026, 5, 16, 12, 0).toISOString());
    expect(logsOnLocalDay([same, other], toDateKey(day))).toEqual([same]);
  });
});

describe("sumTotals", () => {
  it("sums two totals", () => {
    const a = makeLog("2026-01-01T12:00:00Z");
    const b = makeLog("2026-01-01T13:00:00Z");
    const sum = sumTotals([a, b]);
    expect(sum.calories).toBe(200);
    expect(sum.protein_g).toBe(20);
    expect(sum.fibre_g).toBe(100);
  });

  it("sums an empty list to zero", () => {
    expect(sumTotals([])).toEqual({ ...EMPTY_TOTALS });
  });
});

describe("lastNDaysTotals", () => {
  it("returns a continuous window ending today", () => {
    const out = lastNDaysTotals([], 7);
    expect(out.length).toBe(7);
    expect(out[6].date).toBe(toDateKey());
    expect(out[0].calories).toBe(0);
  });

  it("buckets a log into the right day", () => {
    const now = new Date();
    const out = lastNDaysTotals([makeLog(now.toISOString())], 3);
    expect(out[2].calories).toBe(100);
  });
});

describe("averageTotals", () => {
  it("returns zeroes for an empty list", () => {
    expect(averageTotals([])).toEqual({ ...EMPTY_TOTALS });
  });

  it("averages across days with logged calories", () => {
    const daily = [
      { date: "a", label: "A", ...fullTotals },
      { date: "b", label: "B", calories: 300, protein_g: 30, carbs_g: 0, fats_g: 0, cholesterol_mg: 0, fibre_g: 0 },
    ];
    const avg = averageTotals(daily);
    expect(avg.calories).toBe(200);
    expect(avg.protein_g).toBe(20);
  });
});