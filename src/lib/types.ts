import { z } from "zod";

export const MEAL_TYPES = ["Breakfast", "Lunch", "Dinner", "Snack", "Drinks"] as const;
export type MealType = (typeof MEAL_TYPES)[number];

/** Schema the AI must satisfy when analyzing a meal image / notes. */
export const mealSchema = z.object({
  meal_type: z.enum(MEAL_TYPES),
  description: z.string().describe("A concise summary of the food items identified."),
  food_name: z
    .string()
    .describe(
      "A short, reusable catalog label for this food — 2-5 words, singular, title case. " +
        "This names the *kind* of food, not this serving of it: omit all counts, weights, " +
        'volumes, portions and serving fractions, since quantity is tracked separately. ' +
        'E.g. "Pan-fried Egg" (not "2 fried eggs"), "Chicken Kebab Wrap" (not "half a wrap"), ' +
        '"Oat Milk Latte" (not "16oz oat latte"). Keep a brand or product name when it ' +
        'identifies the food itself, e.g. "Huel Black Vanilla".'
    ),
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

export type MacroKey = "calories" | "protein_g" | "carbs_g" | "fats_g" | "cholesterol_mg";

/**
 * A saved/frequent food in the catalog. Macros are stored per `serving_size`
 * of `serving_unit` (e.g. 100 of "g", or 1 of "wrap") — logging an amount in
 * that same unit scales all five macros proportionally.
 */
export interface SavedFood {
  id: string;
  name: string;
  meal_type: MealType;
  location: string;
  serving_unit: string;
  serving_size: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fats_g: number;
  cholesterol_mg: number;
  usage_count: number;
  last_used_at: string;
  created_at: string;
}

/**
 * A goal range for a single macro. Either bound is optional — `0` means
 * "no limit on that side":
 *  - `min` is the floor ("eat at least this much", e.g. protein)
 *  - `max` is the ceiling ("stay under this", e.g. cholesterol)
 *  - both set describes an acceptable band (e.g. calories)
 */
export interface GoalRange {
  min: number;
  max: number;
}

export const EMPTY_RANGE: GoalRange = { min: 0, max: 0 };

/** Active goal configuration — a floor/ceiling range per macro. */
export interface Goals {
  timestamp: string;
  calories: GoalRange;
  protein_g: GoalRange;
  carbs_g: GoalRange;
  fats_g: GoalRange;
  cholesterol_mg: GoalRange;
}

export const DEFAULT_GOALS: Goals = {
  timestamp: new Date(0).toISOString(),
  calories: { min: 1800, max: 2200 },
  protein_g: { min: 140, max: 0 },
  carbs_g: { min: 0, max: 250 },
  fats_g: { min: 0, max: 70 },
  cholesterol_mg: { min: 0, max: 300 },
};

/**
 * One AI call's token usage, persisted to the `Usage` sheet so cost history
 * survives (Vercel Hobby keeps runtime logs only briefly). `cost_usd` is 0 when
 * no pricing env vars are configured.
 */
export interface UsageRecord {
  timestamp: string;
  date: string;
  /** Which action ran, e.g. "analyzeMealImage" or "refineMealAnalysis". */
  action: string;
  model: string;
  reasoning_effort: string;
  images: number;
  input_tokens: number;
  cached_input_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  total_tokens: number;
  cost_usd: number;
}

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
