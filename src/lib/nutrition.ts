import { EMPTY_TOTALS, type MacroTotals, type MealLog } from "./types";
import { toDateKey } from "./utils";

export function sumTotals(logs: MacroTotals[]): MacroTotals {
  return logs.reduce<MacroTotals>(
    (acc, l) => ({
      calories: acc.calories + l.calories,
      protein_g: acc.protein_g + l.protein_g,
      carbs_g: acc.carbs_g + l.carbs_g,
      fats_g: acc.fats_g + l.fats_g,
      cholesterol_mg: acc.cholesterol_mg + l.cholesterol_mg,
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
 */
export function lastNDaysTotals(logs: MealLog[], days: number): DailyTotals[] {
  const byDate = new Map<string, MealLog[]>();
  for (const log of logs) {
    const arr = byDate.get(log.date) ?? [];
    arr.push(log);
    byDate.set(log.date, arr);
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
  };
}
