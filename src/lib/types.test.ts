import { describe, expect, it } from "vitest";
import {
  DEFAULT_GOALS,
  EMPTY_RANGE,
  EMPTY_TOTALS,
  MEAL_TYPES,
  WORKOUT_TYPES,
  mealRefinementSchema,
  mealSchema,
  weeklyReviewSchema,
} from "./types";

const validMeal = {
  meal_type: "Lunch",
  description: "Chicken salad",
  food_name: "Chicken Salad",
  calories: 500,
  protein_g: 30,
  carbs_g: 40,
  fats_g: 20,
  cholesterol_mg: 50,
  fibre_g: 5,
};

describe("meal schema", () => {
  it("parses a valid estimate", () => {
    expect(mealSchema.parse(validMeal).meal_type).toBe("Lunch");
  });

  it("rejects an invalid meal type", () => {
    expect(() => mealSchema.parse({ ...validMeal, meal_type: "Brunch" })).toThrow();
  });

  it("mealRefinementSchema adds a reply", () => {
    const out = mealRefinementSchema.parse({ ...validMeal, reply: "Looks right." });
    expect(out.reply).toBe("Looks right.");
  });
});

describe("weeklyReviewSchema", () => {
  const valid = {
    headline: "Great week",
    snippets: [{ label: "Avg calories", value: "1,900 kcal", delta: "", status: "neutral" as const }],
    wins: ["hit protein", "no desserts"],
    watch_outs: [{ item: "BBQ", note: "900 kcal" }],
    note: "",
    focus_headline: "Keep protein up",
    focus_detail: "Aim for 140 g daily.",
    focus_metric: {
      type: "protein_daily_avg" as const,
      target: 140,
      direction: "at_least" as const,
      unit: "g",
      label: "Avg protein",
    },
    proposed_goals: null,
    goals_rationale: "",
  };

  it("parses a valid review", () => {
    expect(weeklyReviewSchema.parse(valid).wins).toHaveLength(2);
  });

  it("rejects a bad focus metric type", () => {
    expect(() =>
      weeklyReviewSchema.parse({ ...valid, focus_metric: { ...valid.focus_metric, type: "bogus" } }),
    ).toThrow();
  });
});

describe("constants", () => {
  it("exposes the canonical meal and workout types", () => {
    expect(MEAL_TYPES).toEqual(["Breakfast", "Lunch", "Dinner", "Snack", "Drinks"]);
    expect(WORKOUT_TYPES).toContain("Strength");
  });

  it("provides sane defaults and empty values", () => {
    expect(DEFAULT_GOALS.calories.min).toBe(1800);
    expect(DEFAULT_GOALS.protein_g.min).toBe(140);
    expect(EMPTY_RANGE).toEqual({ min: 0, max: 0 });
    expect(EMPTY_TOTALS.calories).toBe(0);
  });
});