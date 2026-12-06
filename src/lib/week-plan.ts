import { MACROS } from "./macros";
import { sumTotals } from "./nutrition";
import { dayKeyForLog, weekDayKeys, weekStartOf } from "./weekly";
import { formatNumber } from "./utils";
import { DEFAULT_WEEK_SPLIT } from "./types";
import type { GoalRange, Goals, MacroKey, MealLog, WeekSplitPolicy } from "./types";

/*
 * Weekday / weekend goal split. Mon–Thu are weekdays, Sat–Sun are weekends, and
 * Friday is the swing day decided from how Mon–Thu actually went.
 *
 * The whole module is pure: callers pass the day key (already resolved in the
 * viewer's timezone, like everywhere else in the app) and the week's figures.
 *
 * The invariant that makes this safe: weekday and weekend targets are *derived*
 * from one base set read as the weekly average, scaled so that
 *   5 × weekday + 2 × weekend  ===  7 × base
 * holds exactly (±1/day from rounding). The weekly budget therefore survives any
 * boost setting, and `computeWeekPacing` — which paces against `bound × 7` — keeps
 * working untouched.
 */

export type DayCategory = "weekday" | "swing" | "weekend";
export type FridayMode = "strict" | "relaxed";

/** Why a Friday ended up strict (empty string when it is relaxed). */
export type StrictReason = "" | "disabled" | "not_enough_data" | "calories" | "protein" | "both";

/**
 * The macros the weekend relaxation applies to: the calorie band plus the
 * ceilings. Floors (protein, fibre) are deliberately excluded — a cheat day
 * should cost calories, not protein, and holding the protein floor is what keeps
 * the Friday protein check meaningful. Derived from `MACROS` so adding a macro
 * there picks the right side automatically.
 */
export const SPLIT_MACROS: MacroKey[] = MACROS.filter((m) => m.kind !== "floor").map((m) => m.key);

/** Index of a day key within its Mon–Sun week: 0 = Mon … 6 = Sun, or -1 if unparseable. */
export function weekdayIndex(dayKey: string): number {
  return weekDayKeys(weekStartOf(dayKey)).indexOf(dayKey);
}

/**
 * Mon–Thu → "weekday", Fri → "swing", Sat–Sun → "weekend". An unparseable key
 * falls back to "weekday", the conservative (strict) side.
 */
export function dayCategory(dayKey: string): DayCategory {
  const i = weekdayIndex(dayKey);
  if (i === 4) return "swing";
  if (i === 5 || i === 6) return "weekend";
  return "weekday";
}

/**
 * The multipliers applied to the base (weekly-average) bounds. Solves
 * `5·x + 2·r·x = 7` for a weekday share `x`, where `r` is the weekend boost — so
 * the week always sums back to seven base days.
 */
export function splitFactors(policy: WeekSplitPolicy): { weekday: number; weekend: number } {
  const r = 1 + Math.max(0, policy.weekendBoostPct) / 100;
  const weekday = 7 / (5 + 2 * r);
  return { weekday, weekend: r * weekday };
}

/** Scales a range by `factor`, leaving an unset (0) bound unset. */
function scaleRange(range: GoalRange, factor: number): GoalRange {
  return {
    min: range.min > 0 ? Math.round(range.min * factor) : 0,
    max: range.max > 0 ? Math.round(range.max * factor) : 0,
  };
}

/** Applies `factor` to the split macros only, holding the floors at base. */
function scaleGoals(base: Goals, factor: number): Goals {
  const out: Goals = { ...base };
  for (const key of SPLIT_MACROS) {
    out[key] = scaleRange(base[key], factor);
  }
  return out;
}

/**
 * The derived weekday and weekend goal sets. With the split disabled — or a 0%
 * boost — both come back equal to `base`.
 */
export function splitGoals(base: Goals, policy: WeekSplitPolicy): { weekday: Goals; weekend: Goals } {
  if (!policy.enabled) return { weekday: base, weekend: base };
  const factors = splitFactors(policy);
  return {
    weekday: scaleGoals(base, factors.weekday),
    weekend: scaleGoals(base, factors.weekend),
  };
}

/** The per-day figures `assessMidweek` needs — structurally a `WeeklyDayStat`. */
export interface MidweekDay {
  calories: number;
  protein_g: number;
  logged: boolean;
}

/** How Mon–Thu went against the weekday plan, and what that means for Friday. */
export interface MidweekAssessment {
  /** How many of Mon–Thu have meals logged. */
  loggedDays: number;
  calories: number;
  /** 4 × the weekday calorie ceiling. */
  calorieBudget: number;
  /** The budget after `calorieThresholdPct` — what intake is actually tested against. */
  calorieAllowance: number;
  calorieOk: boolean;
  protein: number;
  /** 4 × the base protein floor (floors aren't split). */
  proteinTarget: number;
  /** The target after `proteinThresholdPct`. */
  proteinAllowance: number;
  proteinOk: boolean;
  /** Calories banked against the Mon–Thu budget; negative means overspent. */
  banked: number;
  relaxed: boolean;
  reason: StrictReason;
}

/**
 * Decides whether Friday may be relaxed.
 *
 * A bound that isn't set can't be failed, so an unset calorie ceiling or protein
 * floor passes its own check — but `minLoggedDays` still demands evidence that
 * the week was actually tracked, which is what stops an empty Mon–Thu (intake 0,
 * trivially "under budget") from earning a cheat day.
 */
export function assessMidweek(
  monThu: MidweekDay[],
  base: Goals,
  policy: WeekSplitPolicy,
): MidweekAssessment {
  const days = monThu.slice(0, 4);
  const logged = days.filter((d) => d.logged);
  const calories = Math.round(logged.reduce((n, d) => n + d.calories, 0));
  const protein = Math.round(logged.reduce((n, d) => n + d.protein_g, 0));

  const { weekday } = splitGoals(base, policy);
  const calorieBudget = Math.round(weekday.calories.max * 4);
  const calorieAllowance = Math.round((calorieBudget * policy.calorieThresholdPct) / 100);
  const proteinTarget = Math.round(base.protein_g.min * 4);
  const proteinAllowance = Math.round((proteinTarget * policy.proteinThresholdPct) / 100);

  const calorieOk = calorieBudget <= 0 || calories <= calorieAllowance;
  const proteinOk = proteinTarget <= 0 || protein >= proteinAllowance;
  const enoughData = logged.length >= policy.minLoggedDays;

  let reason: StrictReason = "";
  if (!policy.enabled) reason = "disabled";
  else if (!enoughData) reason = "not_enough_data";
  else if (!calorieOk && !proteinOk) reason = "both";
  else if (!calorieOk) reason = "calories";
  else if (!proteinOk) reason = "protein";

  return {
    loggedDays: logged.length,
    calories,
    calorieBudget,
    calorieAllowance,
    calorieOk,
    protein,
    proteinTarget,
    proteinAllowance,
    proteinOk,
    banked: calorieBudget - calories,
    relaxed: reason === "",
    reason,
  };
}

/** The goals in force for one day, plus the status copy explaining why. */
export interface EffectiveDayGoals {
  goals: Goals;
  category: DayCategory;
  /** Only set for a Friday; null on fixed days. */
  fridayMode: FridayMode | null;
  /** Only set for a Friday. */
  assessment: MidweekAssessment | null;
  /** Short badge text, e.g. "Weekday · strict" or "Friday · relaxed". */
  label: string;
  /** One sentence explaining the day's targets. */
  caption: string;
  /** True when a relaxed Friday was trimmed to fit the remaining weekly budget. */
  capped: boolean;
}

/**
 * Trims a relaxed Friday's calorie band to the surplus actually banked, so the
 * week's total can't exceed `7 × base` even when Mon–Thu only just squeaked past
 * the threshold.
 *
 * The lower clamp at the weekday ceiling guarantees a relaxed Friday is never
 * *stricter* than a strict one. The floor is scaled by the same ratio rather than
 * held fixed: at a large boost the weekend floor can sit above the weekday
 * ceiling, and holding it would produce an inverted `min > max` band.
 */
function capFriday(base: Goals, weekday: Goals, weekend: Goals, monThuCalories: number): {
  goals: Goals;
  capped: boolean;
} {
  const ceiling = weekend.calories.max;
  // No calorie ceiling to budget against — nothing to cap.
  if (base.calories.max <= 0 || ceiling <= 0) return { goals: weekend, capped: false };

  const weeklyBudget = base.calories.max * 7;
  const reserveWeekend = ceiling * 2;
  const remaining = weeklyBudget - monThuCalories - reserveWeekend;
  const max = Math.round(Math.min(ceiling, Math.max(weekday.calories.max, remaining)));
  if (max >= ceiling) return { goals: weekend, capped: false };

  const ratio = max / ceiling;
  return {
    goals: {
      ...weekend,
      calories: { min: Math.round(weekend.calories.min * ratio), max },
    },
    capped: true,
  };
}

function strictCaption(a: MidweekAssessment): string {
  const kcal = (n: number) => `${formatNumber(Math.abs(n))} kcal`;
  switch (a.reason) {
    case "not_enough_data":
      return `Only ${a.loggedDays} of Mon–Thu logged — not enough to earn a relaxed Friday.`;
    case "calories":
      return `Mon–Thu ran ${kcal(a.calories - a.calorieAllowance)} over budget — Friday stays strict.`;
    case "protein":
      return `Mon–Thu protein was ${formatNumber(a.proteinAllowance - a.protein)} g short — Friday stays strict.`;
    case "both":
      return (
        `Mon–Thu ran ${kcal(a.calories - a.calorieAllowance)} over and ` +
        `${formatNumber(a.proteinAllowance - a.protein)} g short on protein — Friday stays strict.`
      );
    default:
      return "Friday follows weekday targets.";
  }
}

/**
 * The goals in force on `dayKey`. `monThu` (the first four `WeeklyDayStat`s of
 * that day's week) is only read when `dayKey` is a Friday.
 */
export function effectiveGoalsForDay(args: {
  dayKey: string;
  base: Goals;
  policy: WeekSplitPolicy;
  monThu?: MidweekDay[];
}): EffectiveDayGoals {
  const { dayKey, base, policy, monThu = [] } = args;

  if (!policy.enabled) {
    return {
      goals: base,
      category: dayCategory(dayKey),
      fridayMode: null,
      assessment: null,
      label: "",
      caption: "",
      capped: false,
    };
  }

  const category = dayCategory(dayKey);
  const { weekday, weekend } = splitGoals(base, policy);

  if (category === "weekday") {
    return {
      goals: weekday,
      category,
      fridayMode: null,
      assessment: null,
      label: "Weekday · strict",
      caption: "Mon–Thu run tighter so the weekend has room.",
      capped: false,
    };
  }

  if (category === "weekend") {
    return {
      goals: weekend,
      category,
      fridayMode: null,
      assessment: null,
      label: "Weekend · relaxed",
      caption: "Relaxed — the week's budget already accounts for it.",
      capped: false,
    };
  }

  const assessment = assessMidweek(monThu, base, policy);
  if (!assessment.relaxed) {
    return {
      goals: weekday,
      category,
      fridayMode: "strict",
      assessment,
      label: "Friday · strict",
      caption: strictCaption(assessment),
      capped: false,
    };
  }

  const { goals, capped } = capFriday(base, weekday, weekend, assessment.calories);
  return {
    goals,
    category,
    fridayMode: "relaxed",
    assessment,
    label: "Friday · relaxed",
    caption: capped
      ? `Mon–Thu banked ${formatNumber(assessment.banked)} kcal — Friday opens up to what's left in the week.`
      : `Mon–Thu came in ${formatNumber(assessment.banked)} kcal under budget — Friday gets the weekend range.`,
    capped,
  };
}

/** The Mon–Thu figures of the week containing `dayKey`, straight from the logs. */
export function midweekDaysFromLogs(logs: MealLog[], dayKey: string, tz?: string): MidweekDay[] {
  const keys = weekDayKeys(weekStartOf(dayKey)).slice(0, 4);
  const byDay = new Map<string, MealLog[]>();
  for (const log of logs) {
    const k = dayKeyForLog(log, tz);
    const arr = byDay.get(k) ?? [];
    arr.push(log);
    byDay.set(k, arr);
  }
  return keys.map((k) => {
    const dayLogs = byDay.get(k) ?? [];
    const totals = sumTotals(dayLogs);
    return { calories: totals.calories, protein_g: totals.protein_g, logged: dayLogs.length > 0 };
  });
}

/**
 * Convenience wrapper for the UI: resolves a day's effective goals straight from
 * the raw logs, deriving the Mon–Thu figures itself.
 */
export function weekPlanForDay(args: {
  dayKey: string;
  base: Goals;
  policy: WeekSplitPolicy;
  logs: MealLog[];
  tz?: string;
}): EffectiveDayGoals {
  const { dayKey, base, policy, logs, tz } = args;
  return effectiveGoalsForDay({
    dayKey,
    base,
    policy,
    monThu: policy.enabled ? midweekDaysFromLogs(logs, dayKey, tz) : [],
  });
}

/** Inclusive bounds accepted for each policy field, so the UI and the sheet agree. */
export const WEEK_SPLIT_LIMITS = {
  weekendBoostPct: { min: 0, max: 100 },
  calorieThresholdPct: { min: 50, max: 150 },
  proteinThresholdPct: { min: 50, max: 150 },
  minLoggedDays: { min: 0, max: 4 },
} as const;

function clampField(raw: unknown, key: keyof typeof WEEK_SPLIT_LIMITS): number {
  const { min, max } = WEEK_SPLIT_LIMITS[key];
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return DEFAULT_WEEK_SPLIT[key];
  return Math.min(max, Math.max(min, n));
}

/**
 * Coerces anything (a hand-edited sheet cell, a form payload, a legacy blank)
 * into a valid policy. Every read and write goes through this, so no downstream
 * caller has to defend against a negative boost or a 900% threshold.
 */
export function normalizeWeekSplit(raw: unknown): WeekSplitPolicy {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_WEEK_SPLIT };
  const v = raw as Partial<Record<keyof WeekSplitPolicy, unknown>>;
  return {
    enabled: v.enabled === true,
    weekendBoostPct: clampField(v.weekendBoostPct, "weekendBoostPct"),
    calorieThresholdPct: clampField(v.calorieThresholdPct, "calorieThresholdPct"),
    proteinThresholdPct: clampField(v.proteinThresholdPct, "proteinThresholdPct"),
    minLoggedDays: clampField(v.minLoggedDays, "minLoggedDays"),
  };
}
