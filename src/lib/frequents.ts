import {
  EMPTY_TOTALS,
  FREQUENT_JACCARD,
  FREQUENT_MEDIAN_N,
  FREQUENT_MIN_DAYS,
  FREQUENT_WINDOW_DAYS,
  RECENT_LIMIT,
  type FrequentMeal,
  type MacroKey,
  type MacroTotals,
  type MealLog,
} from "@/lib/types";

/**
 * Pure helpers for the "frequently consumed" feature. No I/O, no API calls —
 * everything is derived from the meal `Logs` history so it can be unit-tested
 * and run on the server without spending tokens.
 */

const MS_PER_DAY = 86_400_000;

const MACRO_KEYS: MacroKey[] = [
  "calories",
  "protein_g",
  "carbs_g",
  "fats_g",
  "cholesterol_mg",
];

// Words that carry no identity for a meal: articles, quantities, units, and
// generic prep adjectives. Stripping these lets wording drift in AI
// descriptions still match the same dish.
const STOPWORDS = new Set([
  "a", "an", "the", "of", "with", "without", "and", "or", "plus", "some", "in",
  "on", "to", "my", "your", "fresh", "cooked", "raw", "served", "topped", "side",
  "sides", "extra", "little", "bit", "piece", "pieces", "slice", "slices", "cup",
  "cups", "bowl", "bowls", "plate", "glass", "g", "kg", "mg", "ml", "l", "oz",
  "lb", "lbs", "tbsp", "tsp", "large", "small", "medium", "half", "whole",
  "approx", "about", "around", "grams", "gram",
]);

const NUMERIC = /^\d+([.,]\d+)?$/;

/** Crude singularization so "eggs" matches "egg", "oats" matches "oat", etc. */
function singularize(word: string): string {
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) {
    return word.slice(0, -1);
  }
  return word;
}

/** Reduces a free-text description to its set of significant ingredient tokens. */
export function normalizeTokens(description: string): Set<string> {
  const tokens = (description ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .filter((t) => !NUMERIC.test(t))
    .filter((t) => !STOPWORDS.has(t))
    .map(singularize)
    .filter((t) => !STOPWORDS.has(t));
  return new Set(tokens);
}

/** Jaccard similarity of two token sets: |A ∩ B| / |A ∪ B|, in [0, 1]. */
export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection++;
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Greedily clusters logs that describe the same meal. Newest-first ordering
 * means each cluster's representative wording is the most recent one. A log
 * joins the best-matching cluster whose Jaccard score clears `threshold`.
 */
export function groupLogs(
  logs: MealLog[],
  threshold = FREQUENT_JACCARD,
): MealLog[][] {
  const sorted = [...logs].sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));
  const clusters: { tokens: Set<string>; logs: MealLog[] }[] = [];

  for (const log of sorted) {
    const tokens = normalizeTokens(log.description);
    let best: { tokens: Set<string>; logs: MealLog[] } | null = null;
    let bestScore = threshold;
    for (const cluster of clusters) {
      const score = jaccard(tokens, cluster.tokens);
      if (score >= bestScore) {
        best = cluster;
        bestScore = score;
      }
    }
    if (best) best.logs.push(log);
    else clusters.push({ tokens, logs: [log] });
  }

  return clusters.map((c) => c.logs);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Per-macro median across the given logs, rounded like `saveLog` does. */
export function medianMacros(logs: MealLog[]): MacroTotals {
  const totals: MacroTotals = { ...EMPTY_TOTALS };
  for (const key of MACRO_KEYS) {
    totals[key] = Math.max(0, Math.round(median(logs.map((l) => l[key]))));
  }
  return totals;
}

function distinctDays(logs: MealLog[]): number {
  return new Set(logs.map((l) => l.date).filter(Boolean)).size;
}

function withinWindow(logs: MealLog[], windowDays: number, now: Date): MealLog[] {
  const cutoff = now.getTime() - windowDays * MS_PER_DAY;
  return logs.filter((l) => {
    const t = new Date(l.timestamp).getTime();
    return Number.isFinite(t) && t >= cutoff;
  });
}

/** Turns a cluster (newest-first) into a reusable, auto-detected FrequentMeal. */
function toFrequent(members: MealLog[], medianN: number): FrequentMeal {
  const newest = members[0];
  const macros = medianMacros(members.slice(0, medianN));
  return {
    id: `auto:${newest.id}`,
    meal_type: newest.meal_type,
    description: newest.description,
    ...macros,
    source: "auto",
    occurrences: distinctDays(members),
    lastUsed: newest.timestamp,
  };
}

export interface ComputeFrequentsOptions {
  now?: Date;
  minDays?: number;
  windowDays?: number;
  jaccard?: number;
  medianN?: number;
  recentLimit?: number;
}

export interface FrequentsResult {
  /** Meals logged on >= minDays distinct days within the rolling window. */
  frequent: FrequentMeal[];
  /** Most recently logged distinct meals (excluding ones already frequent). */
  recent: FrequentMeal[];
}

/**
 * Derives the auto-surfaced "frequent" and "recent" meal lists from history.
 * Frequency uses distinct days inside a rolling window; macros are the median
 * of the most recent occurrences in each cluster.
 */
export function computeFrequents(
  logs: MealLog[],
  opts: ComputeFrequentsOptions = {},
): FrequentsResult {
  const now = opts.now ?? new Date();
  const minDays = opts.minDays ?? FREQUENT_MIN_DAYS;
  const windowDays = opts.windowDays ?? FREQUENT_WINDOW_DAYS;
  const medianN = opts.medianN ?? FREQUENT_MEDIAN_N;
  const recentLimit = opts.recentLimit ?? RECENT_LIMIT;

  const clusters = groupLogs(logs, opts.jaccard ?? FREQUENT_JACCARD);

  const frequent: FrequentMeal[] = [];
  const recent: FrequentMeal[] = [];

  for (const members of clusters) {
    const meal = toFrequent(members, medianN);
    recent.push(meal);

    const daysInWindow = distinctDays(withinWindow(members, windowDays, now));
    if (daysInWindow >= minDays) {
      frequent.push({ ...meal, occurrences: daysInWindow });
    }
  }

  frequent.sort(
    (a, b) => b.occurrences - a.occurrences || compareDesc(a.lastUsed, b.lastUsed),
  );

  const frequentIds = new Set(frequent.map((f) => f.id));
  const recentList = recent
    .filter((r) => !frequentIds.has(r.id))
    .sort((a, b) => compareDesc(a.lastUsed, b.lastUsed))
    .slice(0, recentLimit);

  return { frequent, recent: recentList };
}

function compareDesc(a: string, b: string): number {
  return a < b ? 1 : a > b ? -1 : 0;
}
