import type { MacroKey } from "./types";

export interface MacroMeta {
  key: MacroKey;
  goalKey:
    | "target_calories"
    | "target_protein_g"
    | "target_carbs_g"
    | "target_fats_g"
    | "target_cholesterol_mg";
  label: string;
  short: string;
  unit: string;
  /** CSS variable color token defined in globals.css. */
  color: string;
}

export const MACROS: MacroMeta[] = [
  {
    key: "calories",
    goalKey: "target_calories",
    label: "Calories",
    short: "Cal",
    unit: "kcal",
    color: "var(--calories)",
  },
  {
    key: "protein_g",
    goalKey: "target_protein_g",
    label: "Protein",
    short: "Protein",
    unit: "g",
    color: "var(--protein)",
  },
  {
    key: "carbs_g",
    goalKey: "target_carbs_g",
    label: "Carbs",
    short: "Carbs",
    unit: "g",
    color: "var(--carbs)",
  },
  {
    key: "fats_g",
    goalKey: "target_fats_g",
    label: "Fats",
    short: "Fats",
    unit: "g",
    color: "var(--fats)",
  },
  {
    key: "cholesterol_mg",
    goalKey: "target_cholesterol_mg",
    label: "Cholesterol",
    short: "Chol",
    unit: "mg",
    color: "var(--cholesterol)",
  },
];

export const MACRO_BY_KEY = Object.fromEntries(MACROS.map((m) => [m.key, m])) as Record<
  MacroKey,
  MacroMeta
>;
