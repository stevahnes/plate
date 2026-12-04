import { describe, expect, it } from "vitest";
import { currentStage, situationKey } from "./day-stage";
import type { MealLog, Workout } from "./types";

function meal(type: MealLog["meal_type"], timestamp: string): MealLog {
  return {
    id: Math.random().toString(36).slice(2),
    timestamp,
    date: "2026-12-03",
    meal_type: type,
    description: "t",
    calories: 100,
    protein_g: 0,
    carbs_g: 0,
    fats_g: 0,
    cholesterol_mg: 0,
    fibre_g: 0,
    location: "",
  };
}

function workout(timestamp: string): Workout {
  return { id: "w1", timestamp, date: "2026-12-03", type: "Run", note: "" };
}

function at(hour: number): Date {
  return new Date(2026, 11, 3, hour, 0, 0, 0);
}

describe("currentStage", () => {
  it("start of day, then after breakfast, before lunch, after lunch", () => {
    expect(currentStage(at(6), [], []).id).toBe("start");
    expect(currentStage(at(9), [meal("Breakfast", at(8).toISOString())], []).id).toBe("after_breakfast");
    expect(currentStage(at(12), [], []).id).toBe("before_lunch");
    expect(currentStage(at(13), [meal("Lunch", at(12).toISOString())], []).id).toBe("after_lunch");
  });

  it("before/after dinner and winding down", () => {
    expect(currentStage(at(18), [], []).id).toBe("before_dinner");
    expect(currentStage(at(19), [meal("Dinner", at(19).toISOString())], []).id).toBe("after_dinner");
    expect(currentStage(at(22), [], []).id).toBe("winding_down");
    expect(currentStage(at(2), [], []).id).toBe("winding_down");
  });

  it("prioritizes a recent workout as post_workout", () => {
    const w = workout(at(10).toISOString());
    expect(currentStage(at(10), [], [w]).id).toBe("post_workout");
  });

  it("falls through when a meal was logged after the workout", () => {
    const w = workout(at(10).toISOString());
    const ateSince = meal("Breakfast", at(10).toISOString());
    expect(currentStage(at(10), [ateSince], [w]).id).toBe("after_breakfast");
  });

  it("tolerates an unparseable workout timestamp", () => {
    const w = workout("not-a-date");
    expect(currentStage(at(10), [], [w]).id).toBe("start");
  });

  it("tolerates an unparseable meal timestamp when comparing ateSince", () => {
    const w = workout(at(10).toISOString());
    const badMeal = meal("Lunch", "not-a-date");
    expect(currentStage(at(10), [badMeal], [w]).id).toBe("post_workout");
  });
});

describe("situationKey", () => {
  it("encodes day + counts + last ids", () => {
    expect(situationKey("2026-12-03", 3, "m-id", 1, "w-id")).toBe("2026-12-03:3:m-id:1:w-id");
  });
});