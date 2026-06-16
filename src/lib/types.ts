import { z } from "zod";

export const MEAL_TYPES = ["Breakfast", "Lunch", "Dinner", "Snack"] as const;
export type MealType = (typeof MEAL_TYPES)[number];

/** Schema the AI must satisfy when analyzing a meal image / notes. */
export const mealSchema = z.object({
  meal_type: z.enum(MEAL_TYPES),
  description: z.string().describe("A concise summary of the food items identified."),
  calories: z.number().describe("Total estimated calories (kcal)."),
  protein_g: z.number().describe("Grams of protein."),
  carbs_g: z.number().describe("Grams of carbohydrates."),
  fats_g: z.number().describe("Grams of fat."),
  cholesterol_mg: z.number().describe("Milligrams of cholesterol."),
});

export type MealAnalysis = z.infer<typeof mealSchema>;

/**
 * Schema for a refinement turn: a re-evaluated estimate plus a short reply
 * addressing the user's challenge/question.
 */
export const mealRefinementSchema = mealSchema.extend({
  reply: z
    .string()
    .describe(
      "A concise (1-3 sentence) reply to the user: explain your reasoning, what you changed, or answer their question."
    ),
});

export type MealRefinement = z.infer<typeof mealRefinementSchema>;

/** A persisted meal entry (mirrors the `Logs` sheet columns). */
export interface MealLog {
  id: string;
  timestamp: string;
  date: string;
  meal_type: MealType;
  description: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fats_g: number;
  cholesterol_mg: number;
  location: string;
}

/** Active goal configuration (mirrors the `Goals` sheet columns). */
export interface Goals {
  timestamp: string;
  target_calories: number;
  target_protein_g: number;
  target_carbs_g: number;
  target_fats_g: number;
  target_cholesterol_mg: number;
}

export const DEFAULT_GOALS: Goals = {
  timestamp: new Date(0).toISOString(),
  target_calories: 2000,
  target_protein_g: 140,
  target_carbs_g: 220,
  target_fats_g: 65,
  target_cholesterol_mg: 300,
};

export type MacroKey = "calories" | "protein_g" | "carbs_g" | "fats_g" | "cholesterol_mg";

export interface MacroTotals {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fats_g: number;
  cholesterol_mg: number;
}

export const EMPTY_TOTALS: MacroTotals = {
  calories: 0,
  protein_g: 0,
  carbs_g: 0,
  fats_g: 0,
  cholesterol_mg: 0,
};
