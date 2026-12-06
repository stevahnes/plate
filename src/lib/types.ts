import { z } from "zod";

export const MEAL_TYPES = ["Breakfast", "Lunch", "Dinner", "Snack", "Drinks"] as const;
export type MealType = (typeof MEAL_TYPES)[number];

/** The activity types a user can log, so the coach can prompt refuelling. */
export const WORKOUT_TYPES = ["Run", "Strength", "Cycle", "Pilates", "Yoga", "Other"] as const;
export type WorkoutType = (typeof WORKOUT_TYPES)[number];

/** A logged workout (mirrors the `Workouts` sheet columns). */
export interface Workout {
  id: string;
  timestamp: string;
  date: string;
  type: WorkoutType;
  /** Optional free-text detail, e.g. "10k easy", "leg day". */
  note: string;
}

/**
 * The event that just prompted a coaching nudge (a meal or workout was logged).
 * Shared client/server so both sides construct/consume the same shape.
 */
export interface CoachTrigger {
  kind: "meal" | "workout";
  eventIso: string;
  mealType?: MealType;
  workoutType?: WorkoutType;
}

/** Which AI coach surface a feedback rating is about. */
export type CoachFeedbackSource = "coach" | "stage" | "goal_chat" | "weekly";
export type CoachRating = "up" | "down";

/** A thumbs rating on an AI coach suggestion (mirrors the `CoachFeedback` sheet). */
export interface CoachFeedback {
  id: string;
  timestamp: string;
  date: string;
  source: CoachFeedbackSource;
  /** The model id that produced the rated suggestion (captured at write time). */
  model: string;
  rating: CoachRating;
  /** Free-text "why", for thumbs-down (optional); empty otherwise. */
  reason: string;
  /** Short title of the rated suggestion, where one exists. */
  headline: string;
  /** The suggestion text being rated. */
  suggestion: string;
  /** Short per-source hint: the prompt (coach), stage id, prior message, or week. */
  context: string;
}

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
  fibre_g: z.number().describe("Grams of dietary fibre."),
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
  fibre_g: number;
  location: string;
}

export type MacroKey =
  | "calories"
  | "protein_g"
  | "carbs_g"
  | "fats_g"
  | "cholesterol_mg"
  | "fibre_g";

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
  fibre_g: number;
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
  fibre_g: GoalRange;
}

export const DEFAULT_GOALS: Goals = {
  timestamp: new Date(0).toISOString(),
  calories: { min: 1800, max: 2200 },
  protein_g: { min: 140, max: 0 },
  carbs_g: { min: 0, max: 250 },
  fats_g: { min: 0, max: 70 },
  cholesterol_mg: { min: 0, max: 300 },
  fibre_g: { min: 30, max: 0 },
};

/* ------------------------------------------------------------------ */
/* Weekday / weekend split                                             */
/* ------------------------------------------------------------------ */

/**
 * Policy for splitting the week into stricter weekdays and relaxed weekends,
 * while keeping the overall weekly calorie budget intact.
 *
 * The user still sets ONE set of daily goals (`Goals`), which the split reads as
 * the *weekly average*. Weekday and weekend targets are then derived from it, so
 * `4 × weekday + Friday + 2 × weekend` always equals `7 × base` — the budget
 * can't be blown by mis-entering numbers.
 *
 * Mon–Thu are weekdays and Sat–Sun are weekends. Friday is the swing day: it
 * follows weekday targets unless Mon–Thu came in on track (see
 * `assessMidweek`), in which case it is relaxed up to the surplus actually
 * banked.
 */
export interface WeekSplitPolicy {
  /** Off by default — existing goals behave exactly as before until opted in. */
  enabled: boolean;
  /**
   * How much more a weekend day gets than a weekday, as a percentage. 20 means a
   * weekend day's calorie band is 1.2× a weekday's. 0 makes every day equal.
   */
  weekendBoostPct: number;
  /**
   * Share of the Mon–Thu weekday calorie budget you must be at or under to earn
   * a relaxed Friday. 100 = "at or under budget"; 105 would allow 5% over.
   */
  calorieThresholdPct: number;
  /**
   * Share of the Mon–Thu protein floor you must have hit to earn a relaxed
   * Friday. 95 = "within 5% of the floor".
   */
  proteinThresholdPct: number;
  /**
   * How many of Mon–Thu must have meals logged before Friday can be relaxed.
   * Guards the degenerate case: with nothing logged, intake is 0, which would
   * otherwise pass the calorie check and relax Friday on no evidence.
   */
  minLoggedDays: number;
}

export const DEFAULT_WEEK_SPLIT: WeekSplitPolicy = {
  enabled: false,
  weekendBoostPct: 20,
  calorieThresholdPct: 100,
  proteinThresholdPct: 95,
  minLoggedDays: 4,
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
  fibre_g: number;
}

export const EMPTY_TOTALS: MacroTotals = {
  calories: 0,
  protein_g: 0,
  carbs_g: 0,
  fats_g: 0,
  cholesterol_mg: 0,
  fibre_g: 0,
};

/* ------------------------------------------------------------------ */
/* Weekly review                                                       */
/* ------------------------------------------------------------------ */

/**
 * A machine-trackable focus for the coming week. The dashboard turns this into
 * a live counter (e.g. "Avg protein: 128 / 140 g"). Every metric maps to one of
 * the six tracked macros so the target is always objective and user-verifiable.
 * `type: "none"` is a purely qualitative focus (e.g. "one starch at dinner")
 * with no live metric.
 */
export type WeeklyFocusMetricType =
  | "calorie_weekly_avg"
  | "protein_daily_avg"
  | "carbs_daily_avg"
  | "fat_daily_avg"
  | "cholesterol_daily_avg"
  | "fibre_daily_avg"
  | "none";

export type WeeklyFocusDirection = "at_most" | "at_least" | "around";

export interface WeeklyFocusMetric {
  type: WeeklyFocusMetricType;
  /** The number to hit/stay-under/stay-around. Ignored when type is "none". */
  target: number;
  direction: WeeklyFocusDirection;
  unit: string;
  /** Short label for the counter, e.g. "Avg protein", "Weekly avg". */
  label: string;
}

export type WeeklySnippetStatus = "good" | "warn" | "bad" | "neutral";

/** A single TL;DR card at the top of the review. */
export interface WeeklySnippet {
  label: string;
  value: string;
  /** Optional week-over-week movement, e.g. "↓ 113 kcal". */
  delta: string;
  status: WeeklySnippetStatus;
}

export interface WeeklyDayStat extends MacroTotals {
  date: string;
  /** Weekday short label, e.g. "Mon". */
  label: string;
  logged: boolean;
}

/** Deterministic, code-computed figures for a week (never AI-invented). */
export interface WeeklyStats {
  week_start: string;
  week_end: string;
  days: WeeklyDayStat[];
  /** Average across days that have any logged calories. */
  averages: MacroTotals;
  totals: MacroTotals;
  loggedDays: number;
  daysOverCalorieCeiling: number;
}

/** A persisted weekly review (mirrors the `WeeklyReviews` sheet columns). */
export interface WeeklyReview {
  id: string;
  /** The Monday (YYYY-MM-DD) of the reviewed week — the natural unique key. */
  week_start: string;
  generated_at: string;
  model: string;
  headline: string;
  snippets: WeeklySnippet[];
  /** 2–4 short, concrete wins. */
  wins: string[];
  /** 2–4 things that cost calories/fat this week, each a short item + its cost. */
  watch_outs: WeeklyWatchOut[];
  /** One short line on fibre / cholesterol / the week's trend. May be empty. */
  note: string;
  /** @deprecated Legacy long-form prose — kept so older stored reviews still render. */
  body_markdown: string;
  focus_headline: string;
  focus_detail: string;
  focus_metric: WeeklyFocusMetric;
  /** Proposed adjusted DAILY goals, or null when no change is suggested. */
  proposed_goals: Goals | null;
  goals_rationale: string;
  stats: WeeklyStats;
}

export interface WeeklyWatchOut {
  /** The meal/item, kept short, e.g. "Saturday's BBQ pork". */
  item: string;
  /** Its cost, e.g. "870 kcal · 74g fat". */
  note: string;
}

const goalRangeSchema = z.object({
  min: z.number().describe("Floor (0 = no floor)."),
  max: z.number().describe("Ceiling (0 = no ceiling)."),
});

/**
 * Schema for the AI-generated parts of a weekly review. Deterministic numbers
 * (daily table, averages) are computed in code and injected into
 * the prompt — the model composes prose and chooses a focus, it does not invent
 * the figures.
 */
export const weeklyReviewSchema = z.object({
  headline: z
    .string()
    .describe("One encouraging, specific sentence summarizing the week."),
  snippets: z
    .array(
      z.object({
        label: z.string().describe("Short metric name, e.g. 'Avg calories'."),
        value: z.string().describe("The value with unit, e.g. '1,953 kcal'."),
        delta: z
          .string()
          .describe("Week-over-week movement, e.g. '↓ 113 vs last week'. Empty string if unknown."),
        status: z.enum(["good", "warn", "bad", "neutral"]),
      }),
    )
    .describe("Exactly 3–5 TL;DR cards shown at the top (no more than five)."),
  wins: z
    .array(z.string())
    .describe(
      "2–4 short wins — what went well this week. Each a punchy fragment under ~10 words " +
        "(e.g. 'Protein hit 130g+ every day', 'No desserts Mon–Thu'). No full sentences, no fluff.",
    ),
  watch_outs: z
    .array(
      z.object({
        item: z.string().describe("The meal/item that cost you, short — e.g. \"Saturday's BBQ pork\"."),
        note: z.string().describe("Its cost, e.g. '870 kcal · 74g fat'. Use the provided figures."),
      }),
    )
    .describe(
      "2–4 specific things that held you back, biggest first. Name the actual meal/item from the " +
        "data with its cost. No generic advice here.",
    ),
  note: z
    .string()
    .describe(
      "At most ONE short sentence on fibre, cholesterol, or the overall trend — the single most " +
        "useful aside. Empty string if nothing stands out. Do NOT restate the numbers already in the snippets.",
    ),
  focus_headline: z.string().describe("The single focus for the coming week, as a short imperative."),
  focus_detail: z.string().describe("1-3 sentences explaining the focus and how to apply it."),
  focus_metric: z.object({
    type: z.enum([
      "calorie_weekly_avg",
      "protein_daily_avg",
      "carbs_daily_avg",
      "fat_daily_avg",
      "cholesterol_daily_avg",
      "fibre_daily_avg",
      "none",
    ]),
    target: z.number().describe("The numeric target. Use 0 when type is 'none'."),
    direction: z.enum(["at_most", "at_least", "around"]),
    unit: z.string().describe("e.g. 'kcal', 'g', 'mg'. Empty string when type is 'none'."),
    label: z.string().describe("Short counter label, e.g. 'Avg protein', 'Weekly avg'."),
  }),
  proposed_goals: z
    .object({
      calories: goalRangeSchema,
      protein_g: goalRangeSchema,
      carbs_g: goalRangeSchema,
      fats_g: goalRangeSchema,
      cholesterol_mg: goalRangeSchema,
      fibre_g: goalRangeSchema,
    })
    .nullable()
    .describe("Adjusted DAILY goal ranges, or null when the current targets are fine."),
  goals_rationale: z
    .string()
    .describe("Why the targets should change. Empty string when proposed_goals is null."),
});

export type WeeklyReviewGenerated = z.infer<typeof weeklyReviewSchema>;
