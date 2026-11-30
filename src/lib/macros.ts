import type { MacroKey } from "./types";

/**
 * How a macro's goal is naturally oriented. Drives sensible defaults, copy,
 * and how a legacy single `target` value is migrated into a floor/ceiling range:
 *  - "floor"   → you want to hit at least this much (e.g. protein)
 *  - "ceiling" → you want to stay under this much (e.g. cholesterol)
 *  - "band"    → an acceptable range with both ends (e.g. calories)
 */
export type GoalKind = "floor" | "ceiling" | "band";

export interface MacroMeta {
  key: MacroKey;
  kind: GoalKind;
  label: string;
  short: string;
  unit: string;
  /** CSS variable color token defined in globals.css. */
  color: string;
}

export const MACROS: MacroMeta[] = [
  {
    key: "calories",
    kind: "band",
    label: "Calories",
    short: "Cal",
    unit: "kcal",
    color: "var(--calories)",
  },
  {
    key: "protein_g",
    kind: "floor",
    label: "Protein",
    short: "Protein",
    unit: "g",
    color: "var(--protein)",
  },
  {
    key: "carbs_g",
    kind: "ceiling",
    label: "Carbs",
    short: "Carbs",
    unit: "g",
    color: "var(--carbs)",
  },
  {
    key: "fats_g",
    kind: "ceiling",
    label: "Fats",
    short: "Fats",
    unit: "g",
    color: "var(--fats)",
  },
  {
    key: "cholesterol_mg",
    kind: "ceiling",
    label: "Cholesterol",
    short: "Chol",
    unit: "mg",
    color: "var(--cholesterol)",
  },
  {
    key: "fibre_g",
    kind: "floor",
    label: "Fibre",
    short: "Fibre",
    unit: "g",
    color: "var(--fibre)",
  },
];

export const MACRO_BY_KEY = Object.fromEntries(MACROS.map((m) => [m.key, m])) as Record<
  MacroKey,
  MacroMeta
>;
