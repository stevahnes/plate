import { EMPTY_TOTALS, type MacroTotals, type MealLog, type SavedFood } from "./types";
import { dateKeyFromTimestamp, toDateKey } from "./utils";

/** Scales a saved food's per-serving macros to the given amount (same unit as `food.serving_unit`). */
export function scaleFoodMacros(food: SavedFood, amount: number): MacroTotals {
  const factor = food.serving_size > 0 ? amount / food.serving_size : 0;
  return {
    calories: food.calories * factor,
    protein_g: food.protein_g * factor,
    carbs_g: food.carbs_g * factor,
    fats_g: food.fats_g * factor,
    cholesterol_mg: food.cholesterol_mg * factor,
    fibre_g: food.fibre_g * factor,
  };
}

/**
 * The logs that fall on `dateKey` in the viewer's timezone. Client-side only —
 * see `lastNDaysTotals` for why.
 */
export function logsOnLocalDay(logs: MealLog[], dateKey: string): MealLog[] {
  return logs.filter((l) => dateKeyFromTimestamp(l.timestamp, l.date) === dateKey);
}

export function sumTotals(logs: MacroTotals[]): MacroTotals {
  return logs.reduce<MacroTotals>(
    (acc, l) => ({
      calories: acc.calories + l.calories,
      protein_g: acc.protein_g + l.protein_g,
      carbs_g: acc.carbs_g + l.carbs_g,
      fats_g: acc.fats_g + l.fats_g,
      cholesterol_mg: acc.cholesterol_mg + l.cholesterol_mg,
      fibre_g: acc.fibre_g + l.fibre_g,
    }),
    { ...EMPTY_TOTALS }
  );
}

export interface DailyTotals extends MacroTotals {
  date: string;
  label: string;
}

/**
 * Builds an array of per-day totals for the last `days` days (inclusive of today),
 * filling in zero-days so charts/sparklines are continuous.
 *
 * Days are bucketed by the viewer's local day, derived from each log's UTC
 * timestamp — so this must be called from a client component, where "today" and
 * the weekday labels resolve against the device's timezone.
 */
export function lastNDaysTotals(logs: MealLog[], days: number): DailyTotals[] {
  const byDate = new Map<string, MealLog[]>();
  for (const log of logs) {
    const key = dateKeyFromTimestamp(log.timestamp, log.date);
    const arr = byDate.get(key) ?? [];
    arr.push(log);
    byDate.set(key, arr);
  }

  const out: DailyTotals[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = toDateKey(d);
    const totals = sumTotals(byDate.get(key) ?? []);
    out.push({
      date: key,
      label: d.toLocaleDateString("en-US", { weekday: "short" }),
      ...totals,
    });
  }
  return out;
}

export function averageTotals(daily: DailyTotals[]): MacroTotals {
  const active = daily.filter((d) => d.calories > 0);
  if (active.length === 0) return { ...EMPTY_TOTALS };
  const sum = sumTotals(active);
  return {
    calories: sum.calories / active.length,
    protein_g: sum.protein_g / active.length,
    carbs_g: sum.carbs_g / active.length,
    fats_g: sum.fats_g / active.length,
    cholesterol_mg: sum.cholesterol_mg / active.length,
    fibre_g: sum.fibre_g / active.length,
  };
}
