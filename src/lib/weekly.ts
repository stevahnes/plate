import {
  EMPTY_TOTALS,
  type ExtrasRules,
  type Goals,
  type MacroTotals,
  type MealLog,
  type WeeklyDayStat,
  type WeeklyExtra,
  type WeeklyFocusMetric,
  type WeeklyStats,
} from "./types";
import { sumTotals } from "./nutrition";
import { dateKeyInZone, dateKeyFromTimestamp, toDateKey } from "./utils";

/*
 * Week math. Weeks run Monday–Sunday. Day keys are plain YYYY-MM-DD strings;
 * all arithmetic is done in UTC to stay free of the viewer's local offset (the
 * *bucketing* of a log into a day still honours the viewer's/caller's zone via
 * `dayKeyForLog`). This file is deliberately NOT `server-only`: the dashboard
 * widget and the generate-review server action both use it, so the extras count
 * stays identical in both places.
 */

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function keyToUTCDate(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function utcDateToKey(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Shifts a YYYY-MM-DD key by `n` days. */
export function addDaysKey(key: string, n: number): string {
  const d = keyToUTCDate(key);
  d.setUTCDate(d.getUTCDate() + n);
  return utcDateToKey(d);
}

/** The Monday (YYYY-MM-DD) of the week containing `key`. */
export function weekStartOf(key: string): string {
  const d = keyToUTCDate(key);
  const dow = d.getUTCDay(); // 0=Sun … 6=Sat
  const offset = (dow + 6) % 7; // days since Monday
  d.setUTCDate(d.getUTCDate() - offset);
  return utcDateToKey(d);
}

/** The local day key for `date` — zone-aware when `tz` is given. */
export function dayKey(date: Date, tz?: string): string {
  return tz ? dateKeyInZone(date, tz) : toDateKey(date);
}

/** Monday of the week that `date` falls in. */
export function currentWeekStart(date: Date = new Date(), tz?: string): string {
  return weekStartOf(dayKey(date, tz));
}

/** Monday of the most recently *completed* week (the review's subject). */
export function completedWeekStart(date: Date = new Date(), tz?: string): string {
  return addDaysKey(currentWeekStart(date, tz), -7);
}

/** The seven day keys Mon→Sun for a week. */
export function weekDayKeys(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysKey(weekStart, i));
}

/** The day a log belongs to — zone-aware when `tz` is given. */
export function dayKeyForLog(log: MealLog, tz?: string): string {
  if (tz) {
    const d = new Date(log.timestamp);
    return Number.isNaN(d.getTime()) ? log.date : dateKeyInZone(d, tz);
  }
  return dateKeyFromTimestamp(log.timestamp, log.date);
}

/** Logs that fall within the Mon–Sun week starting at `weekStart`. */
export function logsInWeek(logs: MealLog[], weekStart: string, tz?: string): MealLog[] {
  const keys = new Set(weekDayKeys(weekStart));
  return logs.filter((l) => keys.has(dayKeyForLog(l, tz)));
}

/*
 * "Extras" — desserts, sweet drinks, fried sides and alcohol. This is a
 * heuristic keyword match on the meal description; it is the single source of
 * truth for the extras COUNT (so the dashboard counter and the weekly review
 * always agree). The AI review can itemise further in prose. Tune the list
 * freely — word boundaries keep short words like "gin" from matching "ginger".
 */
export const DEFAULT_EXTRA_KEYWORDS: string[] = [
  // sweets & desserts
  "cake", "cookie", "biscuit", "pastry", "croissant", "bolo", "gelato",
  "ice cream", "sorbet", "chocolate", "mousse", "wafer", "muffin", "donut",
  "doughnut", "waffle", "mooncake", "tang yuan", "financier", "cream puff",
  "rasmalai", "kaya", "condensed milk", "gummy", "brownie", "pie", "tart",
  "pudding", "custard", "macaron", "churro", "dessert",
  // fried sides
  "fries", "fried chicken", "karaage", "katsu", "youtiao", "tempura", "nugget",
  // alcohol
  "whisky", "whiskey", "wine", "beer", "sake", "soju", "cocktail", "gin",
  "vodka", "rum", "champagne", "prosecco", "cider", "highball", "margarita",
];

/** The starting extras definition, used until the user adjusts it. */
export const DEFAULT_EXTRAS_RULES: ExtrasRules = {
  include: DEFAULT_EXTRA_KEYWORDS,
  exclude: [],
};

/** Escapes a keyword for safe use inside a RegExp. */
function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compile(keywords: string[]): RegExp | null {
  const cleaned = keywords.map((k) => k.trim()).filter(Boolean).map(escapeRe);
  if (cleaned.length === 0) return null;
  return new RegExp(`\\b(${cleaned.join("|")})\\b`, "i");
}

/**
 * Whether a logged meal counts as an "extra" under the given rules (defaults to
 * the built-in list). `include` flags it; an `exclude` match carves it back out.
 */
export function isExtra(log: MealLog, rules: ExtrasRules = DEFAULT_EXTRAS_RULES): boolean {
  const text = log.description || "";
  const include = compile(rules.include);
  if (!include || !include.test(text)) return false;
  const exclude = compile(rules.exclude);
  return !(exclude && exclude.test(text));
}

/** Builds the deterministic per-week figures used by the review + dashboard. */
export function buildWeeklyStats(
  logs: MealLog[],
  weekStart: string,
  goals: Goals,
  tz?: string,
  rules: ExtrasRules = DEFAULT_EXTRAS_RULES,
): WeeklyStats {
  const keys = weekDayKeys(weekStart);
  const byDay = new Map<string, MealLog[]>();
  for (const log of logsInWeek(logs, weekStart, tz)) {
    const k = dayKeyForLog(log, tz);
    const arr = byDay.get(k) ?? [];
    arr.push(log);
    byDay.set(k, arr);
  }

  const ceiling = goals.calories.max > 0 ? goals.calories.max : 0;
  const days: WeeklyDayStat[] = keys.map((k) => {
    const dayLogs = byDay.get(k) ?? [];
    const totals = sumTotals(dayLogs);
    return {
      date: k,
      label: keyToUTCDate(k).toLocaleDateString("en-US", {
        weekday: "short",
        timeZone: "UTC",
      }),
      logged: dayLogs.length > 0,
      ...totals,
    };
  });

  const loggedStats = days.filter((d) => d.logged);
  const totals = sumTotals(loggedStats);
  const averages = averageOf(loggedStats);
  const daysOverCalorieCeiling =
    ceiling > 0 ? loggedStats.filter((d) => d.calories > ceiling).length : 0;

  const extras: WeeklyExtra[] = logsInWeek(logs, weekStart, tz)
    .filter((l) => isExtra(l, rules))
    .map((l) => ({
      description: l.description,
      date: dayKeyForLog(l, tz),
      calories: Math.round(l.calories),
    }))
    .sort((a, b) => b.calories - a.calories);

  return {
    week_start: weekStart,
    week_end: addDaysKey(weekStart, 6),
    days,
    averages,
    totals,
    loggedDays: loggedStats.length,
    daysOverCalorieCeiling,
    extras,
    extrasCount: extras.length,
    extrasCalories: extras.reduce((s, e) => s + e.calories, 0),
  };
}

function averageOf(days: MacroTotals[]): MacroTotals {
  if (days.length === 0) return { ...EMPTY_TOTALS };
  const sum = sumTotals(days);
  const n = days.length;
  return {
    calories: sum.calories / n,
    protein_g: sum.protein_g / n,
    carbs_g: sum.carbs_g / n,
    fats_g: sum.fats_g / n,
    cholesterol_mg: sum.cholesterol_mg / n,
    fibre_g: sum.fibre_g / n,
  };
}

export interface FocusContributor {
  /** The logged item's description, e.g. "Glass of red wine". */
  label: string;
  /** Short context, e.g. "Sat · 125 kcal". */
  detail: string;
}

export interface FocusProgress {
  type: WeeklyFocusMetric["type"];
  label: string;
  unit: string;
  direction: WeeklyFocusMetric["direction"];
  target: number;
  current: number;
  /** 0..1+ fill for a bar (current / target). */
  ratio: number;
  status: "good" | "warn" | "bad" | "neutral";
  caption: string;
  /**
   * The specific logged items driving the count — populated for `extras_count`
   * (the discrete items that moved the counter), empty for average-based metrics.
   */
  contributors: FocusContributor[];
}

/**
 * Live progress of a focus metric against the *in-progress* week's logs. Used by
 * the dashboard. Returns null for `type: "none"` (qualitative focus, no counter).
 */
export function evaluateFocusMetric(
  metric: WeeklyFocusMetric,
  weekLogs: MealLog[],
  tz?: string,
  rules: ExtrasRules = DEFAULT_EXTRAS_RULES,
): FocusProgress | null {
  if (metric.type === "none") return null;

  let current = 0;
  let contributors: FocusContributor[] = [];
  if (metric.type === "extras_count") {
    const extras = weekLogs.filter((l) => isExtra(l, rules));
    current = extras.length;
    // Name the items that moved the counter, biggest first (same ordering the
    // weekly review uses), so the dashboard can show *what* the extras were.
    contributors = extras
      .map((l) => {
        const day = keyToUTCDate(dayKeyForLog(l, tz)).toLocaleDateString("en-US", {
          weekday: "short",
          timeZone: "UTC",
        });
        const kcal = Math.round(l.calories);
        return {
          label: l.description,
          detail: kcal > 0 ? `${day} · ${kcal} kcal` : day,
          _kcal: kcal,
        };
      })
      .sort((a, b) => b._kcal - a._kcal)
      .map(({ label, detail }) => ({ label, detail }));
  } else {
    // Per-day averages over logged days so far this week.
    const byDay = new Map<string, MealLog[]>();
    for (const l of weekLogs) {
      const k = dayKeyForLog(l, tz);
      const arr = byDay.get(k) ?? [];
      arr.push(l);
      byDay.set(k, arr);
    }
    const perDay = [...byDay.values()].map((d) => sumTotals(d));
    const avg = averageOf(perDay);
    if (metric.type === "calorie_weekly_avg") current = Math.round(avg.calories);
    else if (metric.type === "protein_daily_avg") current = Math.round(avg.protein_g);
    else if (metric.type === "fat_daily_avg") current = Math.round(avg.fats_g);
    else if (metric.type === "fibre_daily_avg") current = Math.round(avg.fibre_g);
  }

  const target = metric.target;
  const ratio = target > 0 ? current / target : 0;

  let status: FocusProgress["status"] = "neutral";
  if (target > 0) {
    if (metric.direction === "at_most") {
      status = current <= target ? "good" : current <= target * 1.1 ? "warn" : "bad";
    } else if (metric.direction === "at_least") {
      status = current >= target ? "good" : current >= target * 0.8 ? "warn" : "bad";
    } else {
      // around
      const drift = Math.abs(current - target) / target;
      status = drift <= 0.05 ? "good" : drift <= 0.12 ? "warn" : "bad";
    }
  }

  const arrow =
    metric.direction === "at_most" ? "≤" : metric.direction === "at_least" ? "≥" : "~";
  const caption = `${current} / ${arrow} ${target} ${metric.unit}`.trim();

  return {
    type: metric.type,
    label: metric.label,
    unit: metric.unit,
    direction: metric.direction,
    target,
    current,
    ratio,
    status,
    caption,
    contributors,
  };
}
