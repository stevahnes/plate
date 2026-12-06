import { describe, expect, it } from "vitest";
import {
  SPLIT_MACROS,
  WEEK_SPLIT_LIMITS,
  assessMidweek,
  dayCategory,
  effectiveGoalsForDay,
  midweekDaysFromLogs,
  normalizeWeekSplit,
  splitFactors,
  splitGoals,
  weekPlanForDay,
  weekdayIndex,
  type MidweekDay,
} from "./week-plan";
import { computeWeekPacing } from "./insights";
import { DEFAULT_GOALS, DEFAULT_WEEK_SPLIT, type Goals, type MealLog, type WeekSplitPolicy } from "./types";

/* The week of 2026-12-07: Mon 07, Tue 08, Wed 09, Thu 10, Fri 11, Sat 12, Sun 13. */
const MON = "2026-12-07";
const THU = "2026-12-10";
const FRI = "2026-12-11";
const SAT = "2026-12-12";
const SUN = "2026-12-13";

const ON: WeekSplitPolicy = { ...DEFAULT_WEEK_SPLIT, enabled: true };

/** Mon–Thu stats: four logged days splitting `calories`/`protein` evenly. */
function monThu(calories: number, protein: number, loggedDays = 4): MidweekDay[] {
  return Array.from({ length: 4 }, (_, i) => ({
    calories: i < loggedDays ? calories / Math.max(1, loggedDays) : 0,
    protein_g: i < loggedDays ? protein / Math.max(1, loggedDays) : 0,
    logged: i < loggedDays,
  }));
}

describe("dayCategory / weekdayIndex", () => {
  it("maps Mon–Thu to weekday, Fri to swing, Sat–Sun to weekend", () => {
    expect(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"].map(dayCategory)).toEqual([
      "weekday",
      "weekday",
      "weekday",
      "weekday",
    ]);
    expect(dayCategory(FRI)).toBe("swing");
    expect(dayCategory(SAT)).toBe("weekend");
    expect(dayCategory(SUN)).toBe("weekend");
  });

  it("indexes Mon→0 … Sun→6 and reports -1 for an unparseable key", () => {
    expect(weekdayIndex(MON)).toBe(0);
    expect(weekdayIndex(SUN)).toBe(6);
    expect(weekdayIndex("not-a-date")).toBe(-1);
  });

  it("falls back to the strict side for an unparseable key", () => {
    expect(dayCategory("not-a-date")).toBe("weekday");
  });
});

describe("splitGoals", () => {
  it("tightens weekdays and relaxes weekends around the base", () => {
    const { weekday, weekend } = splitGoals(DEFAULT_GOALS, ON);
    expect(weekday.calories).toEqual({ min: 1703, max: 2081 });
    expect(weekend.calories).toEqual({ min: 2043, max: 2497 });
    expect(weekday.calories.max).toBeLessThan(DEFAULT_GOALS.calories.max);
    expect(weekend.calories.max).toBeGreaterThan(DEFAULT_GOALS.calories.max);
  });

  // The property the whole design rests on.
  it("preserves the weekly calorie budget at every boost", () => {
    for (const weekendBoostPct of [0, 10, 20, 35, 50, 100]) {
      const { weekday, weekend } = splitGoals(DEFAULT_GOALS, { ...ON, weekendBoostPct });
      const week = weekday.calories.max * 5 + weekend.calories.max * 2;
      // Exact in real arithmetic; each of the 7 days can round by at most 1.
      expect(Math.abs(week - DEFAULT_GOALS.calories.max * 7)).toBeLessThanOrEqual(7);
    }
  });

  it("relaxes the calorie band and the ceilings, holding the floors", () => {
    const { weekday, weekend } = splitGoals(DEFAULT_GOALS, ON);
    expect(SPLIT_MACROS).toEqual(["calories", "carbs_g", "fats_g", "cholesterol_mg"]);

    expect(weekend.carbs_g.max).toBe(284);
    expect(weekend.fats_g.max).toBe(79);
    expect(weekend.cholesterol_mg.max).toBe(341);

    // Floors are identical on both sides and equal to base.
    expect(weekday.protein_g).toEqual(DEFAULT_GOALS.protein_g);
    expect(weekend.protein_g).toEqual(DEFAULT_GOALS.protein_g);
    expect(weekend.fibre_g).toEqual(DEFAULT_GOALS.fibre_g);
  });

  it("is a no-op when disabled or when the boost is zero", () => {
    const off = splitGoals(DEFAULT_GOALS, DEFAULT_WEEK_SPLIT);
    expect(off.weekday).toBe(DEFAULT_GOALS);
    expect(off.weekend).toBe(DEFAULT_GOALS);

    const zero = splitGoals(DEFAULT_GOALS, { ...ON, weekendBoostPct: 0 });
    expect(zero.weekday.calories).toEqual(DEFAULT_GOALS.calories);
    expect(zero.weekend.calories).toEqual(DEFAULT_GOALS.calories);
  });

  it("leaves an unset bound unset", () => {
    const noGoal: Goals = { ...DEFAULT_GOALS, calories: { min: 0, max: 0 } };
    expect(splitGoals(noGoal, ON).weekend.calories).toEqual({ min: 0, max: 0 });
  });

  it("solves 5·weekday + 2·weekend = 7 for the factors", () => {
    const f = splitFactors({ ...ON, weekendBoostPct: 20 });
    expect(f.weekday * 5 + f.weekend * 2).toBeCloseTo(7, 10);
    expect(f.weekend / f.weekday).toBeCloseTo(1.2, 10);
  });

  it("clamps a negative boost to no boost", () => {
    const f = splitFactors({ ...ON, weekendBoostPct: -50 });
    expect(f.weekday).toBeCloseTo(1, 10);
    expect(f.weekend).toBeCloseTo(1, 10);
  });
});

describe("assessMidweek", () => {
  it("computes the Mon–Thu budget from the weekday targets, not the base", () => {
    const a = assessMidweek(monThu(7600, 560), DEFAULT_GOALS, ON);
    expect(a.calorieBudget).toBe(2081 * 4);
    expect(a.calorieAllowance).toBe(8324);
    expect(a.proteinTarget).toBe(560);
    expect(a.proteinAllowance).toBe(532);
    expect(a.banked).toBe(8324 - 7600);
  });

  it("counts only logged days toward intake", () => {
    const a = assessMidweek(monThu(7600, 560, 2), DEFAULT_GOALS, ON);
    expect(a.loggedDays).toBe(2);
    expect(a.calories).toBe(7600);
  });

  it("passes a check whose bound is not set", () => {
    const noBounds: Goals = {
      ...DEFAULT_GOALS,
      calories: { min: 0, max: 0 },
      protein_g: { min: 0, max: 0 },
    };
    const a = assessMidweek(monThu(99999, 0), noBounds, ON);
    expect(a.calorieOk).toBe(true);
    expect(a.proteinOk).toBe(true);
    expect(a.relaxed).toBe(true);
  });

  it("reports 'disabled' when the split is off", () => {
    expect(assessMidweek(monThu(7600, 560), DEFAULT_GOALS, DEFAULT_WEEK_SPLIT).reason).toBe(
      "disabled",
    );
  });

  it("reports 'both' when calories and protein each miss", () => {
    const a = assessMidweek(monThu(9000, 300), DEFAULT_GOALS, ON);
    expect(a.reason).toBe("both");
    expect(a.relaxed).toBe(false);
  });

  it("names both misses in the Friday caption", () => {
    const e = effectiveGoalsForDay({
      dayKey: FRI,
      base: DEFAULT_GOALS,
      policy: ON,
      monThu: monThu(9000, 300),
    });
    expect(e.caption).toContain("676 kcal over");
    expect(e.caption).toContain("232 g short on protein");
  });
});

describe("effectiveGoalsForDay — fixed days", () => {
  it("gives Mon–Thu the strict targets regardless of performance", () => {
    for (const dayKey of [MON, THU]) {
      const e = effectiveGoalsForDay({
        dayKey,
        base: DEFAULT_GOALS,
        policy: ON,
        monThu: monThu(99999, 0),
      });
      expect(e.category).toBe("weekday");
      expect(e.goals.calories).toEqual({ min: 1703, max: 2081 });
      expect(e.label).toBe("Weekday · strict");
      expect(e.fridayMode).toBeNull();
    }
  });

  it("gives Sat–Sun the relaxed targets regardless of performance", () => {
    for (const dayKey of [SAT, SUN]) {
      const e = effectiveGoalsForDay({
        dayKey,
        base: DEFAULT_GOALS,
        policy: ON,
        monThu: monThu(99999, 0),
      });
      expect(e.category).toBe("weekend");
      expect(e.goals.calories).toEqual({ min: 2043, max: 2497 });
      expect(e.label).toBe("Weekend · relaxed");
    }
  });

  it("returns the base goals and no label when the split is off", () => {
    const e = effectiveGoalsForDay({ dayKey: SAT, base: DEFAULT_GOALS, policy: DEFAULT_WEEK_SPLIT });
    expect(e.goals).toBe(DEFAULT_GOALS);
    expect(e.label).toBe("");
    expect(e.caption).toBe("");
    expect(e.assessment).toBeNull();
    expect(e.capped).toBe(false);
  });
});

describe("effectiveGoalsForDay — Friday RELAXED", () => {
  const e = effectiveGoalsForDay({
    dayKey: FRI,
    base: DEFAULT_GOALS,
    policy: ON,
    // 7,600 kcal against an 8,324 budget, protein floor met, all four logged.
    monThu: monThu(7600, 560),
  });

  it("is relaxed when Mon–Thu met both the calorie and protein thresholds", () => {
    expect(e.category).toBe("swing");
    expect(e.fridayMode).toBe("relaxed");
    expect(e.assessment?.calorieOk).toBe(true);
    expect(e.assessment?.proteinOk).toBe(true);
    expect(e.label).toBe("Friday · relaxed");
  });

  it("gets the full weekend range when the banked surplus covers it", () => {
    expect(e.goals.calories).toEqual({ min: 2043, max: 2497 });
    expect(e.capped).toBe(false);
    expect(e.caption).toContain("724 kcal under budget");
  });

  it("relaxes the ceilings but still holds the protein floor", () => {
    expect(e.goals.carbs_g.max).toBe(284);
    expect(e.goals.protein_g).toEqual(DEFAULT_GOALS.protein_g);
  });

  it("caps the calorie ceiling to what the week has left", () => {
    // 8,300 of an 8,324 budget — on track, but only 24 kcal banked.
    const tight = effectiveGoalsForDay({
      dayKey: FRI,
      base: DEFAULT_GOALS,
      policy: ON,
      monThu: monThu(8300, 560),
    });
    expect(tight.fridayMode).toBe("relaxed");
    expect(tight.capped).toBe(true);
    // 15,400 − 8,300 − (2 × 2,497) = 2,106.
    expect(tight.goals.calories.max).toBe(2106);
    expect(tight.goals.calories.max).toBeLessThan(2497);
    // Never stricter than a strict Friday.
    expect(tight.goals.calories.max).toBeGreaterThanOrEqual(2081);
    expect(tight.caption).toContain("what's left in the week");
  });

  it("keeps the band the right way round when a cap bites at a high boost", () => {
    // At +100% the weekend floor (2,800) sits above the weekday ceiling (1,711),
    // so a fixed floor would invert the band.
    const wide = effectiveGoalsForDay({
      dayKey: FRI,
      base: DEFAULT_GOALS,
      policy: { ...ON, weekendBoostPct: 100 },
      monThu: monThu(6000, 560),
    });
    expect(wide.capped).toBe(true);
    expect(wide.goals.calories.min).toBeLessThanOrEqual(wide.goals.calories.max);
    expect(wide.goals.calories).toEqual({ min: 2091, max: 2556 });
  });

  it("skips the cap when no calorie ceiling is set", () => {
    const floorOnly: Goals = { ...DEFAULT_GOALS, calories: { min: 1800, max: 0 } };
    const e2 = effectiveGoalsForDay({
      dayKey: FRI,
      base: floorOnly,
      policy: ON,
      monThu: monThu(1000, 560),
    });
    expect(e2.fridayMode).toBe("relaxed");
    expect(e2.capped).toBe(false);
    expect(e2.goals.calories.max).toBe(0);
  });
});

describe("effectiveGoalsForDay — Friday STRICT", () => {
  it("is strict when Mon–Thu went over the calorie threshold", () => {
    const e = effectiveGoalsForDay({
      dayKey: FRI,
      base: DEFAULT_GOALS,
      policy: ON,
      monThu: monThu(9000, 560), // protein fine, calories over 8,324
    });
    expect(e.fridayMode).toBe("strict");
    expect(e.assessment?.reason).toBe("calories");
    expect(e.assessment?.proteinOk).toBe(true);
    expect(e.goals.calories).toEqual({ min: 1703, max: 2081 });
    expect(e.caption).toContain("676 kcal over budget");
  });

  it("is strict when Mon–Thu fell short on protein", () => {
    const e = effectiveGoalsForDay({
      dayKey: FRI,
      base: DEFAULT_GOALS,
      policy: ON,
      monThu: monThu(7600, 400), // calories fine, protein under 532
    });
    expect(e.fridayMode).toBe("strict");
    expect(e.assessment?.reason).toBe("protein");
    expect(e.assessment?.calorieOk).toBe(true);
    expect(e.goals.calories).toEqual({ min: 1703, max: 2081 });
    expect(e.caption).toContain("132 g short");
  });

  // The degenerate case: nothing logged means intake 0, which would sail under
  // any budget. Friday must not relax on an absence of evidence.
  it("is strict when Mon–Thu was not logged, despite 'zero' intake passing", () => {
    const e = effectiveGoalsForDay({
      dayKey: FRI,
      base: DEFAULT_GOALS,
      policy: ON,
      monThu: monThu(0, 0, 0),
    });
    expect(e.assessment?.calories).toBe(0);
    expect(e.assessment?.calorieOk).toBe(true); // 0 is under budget …
    expect(e.assessment?.reason).toBe("not_enough_data"); // … but unearned
    expect(e.fridayMode).toBe("strict");
    expect(e.caption).toContain("Only 0 of Mon–Thu logged");
  });

  it("is strict when only some of Mon–Thu was logged", () => {
    const e = effectiveGoalsForDay({
      dayKey: FRI,
      base: DEFAULT_GOALS,
      policy: ON,
      monThu: monThu(5000, 420, 3),
    });
    expect(e.fridayMode).toBe("strict");
    expect(e.assessment?.reason).toBe("not_enough_data");
  });

  it("relaxes the same week once minLoggedDays is lowered", () => {
    // Calories and protein both clear their bars, so the logged-day count is the
    // only thing standing between this week and a relaxed Friday. Note the
    // protein target stays the full Mon–Thu 560 g however many days were
    // logged — pro-rating it would make an under-logged week easier to pass,
    // which is the very thing `minLoggedDays` is there to prevent.
    const args = { dayKey: FRI, base: DEFAULT_GOALS, policy: ON, monThu: monThu(5000, 560, 3) };
    expect(effectiveGoalsForDay(args).fridayMode).toBe("strict");
    expect(effectiveGoalsForDay(args).assessment?.reason).toBe("not_enough_data");
    expect(
      effectiveGoalsForDay({ ...args, policy: { ...ON, minLoggedDays: 3 } }).fridayMode,
    ).toBe("relaxed");
  });

  it("holds the protein target at the full Mon–Thu figure when days are missing", () => {
    const e = effectiveGoalsForDay({
      dayKey: FRI,
      base: DEFAULT_GOALS,
      policy: { ...ON, minLoggedDays: 3 },
      monThu: monThu(5000, 420, 3),
    });
    expect(e.assessment?.proteinTarget).toBe(560);
    expect(e.assessment?.reason).toBe("protein");
  });

  it("relaxes the same week once the calorie threshold is loosened", () => {
    const over = monThu(9000, 560);
    expect(
      effectiveGoalsForDay({ dayKey: FRI, base: DEFAULT_GOALS, policy: ON, monThu: over })
        .fridayMode,
    ).toBe("strict");
    // 9,000 / 8,324 ≈ 108.1%, so a 110% threshold lets it through.
    expect(
      effectiveGoalsForDay({
        dayKey: FRI,
        base: DEFAULT_GOALS,
        policy: { ...ON, calorieThresholdPct: 110 },
        monThu: over,
      }).fridayMode,
    ).toBe("relaxed");
  });

  it("relaxes the same week once the protein threshold is loosened", () => {
    const short = monThu(7600, 400);
    expect(
      effectiveGoalsForDay({ dayKey: FRI, base: DEFAULT_GOALS, policy: ON, monThu: short })
        .fridayMode,
    ).toBe("strict");
    // 400 / 560 ≈ 71.4%, so a 70% threshold lets it through.
    expect(
      effectiveGoalsForDay({
        dayKey: FRI,
        base: DEFAULT_GOALS,
        policy: { ...ON, proteinThresholdPct: 70 },
        monThu: short,
      }).fridayMode,
    ).toBe("relaxed");
  });

  it("treats a missing monThu as no data", () => {
    const e = effectiveGoalsForDay({ dayKey: FRI, base: DEFAULT_GOALS, policy: ON });
    expect(e.fridayMode).toBe("strict");
    expect(e.assessment?.loggedDays).toBe(0);
  });
});

function log(date: string, over: Partial<MealLog> = {}): MealLog {
  return {
    id: date,
    timestamp: `${date}T12:00:00.000Z`,
    date,
    meal_type: "Lunch",
    description: "x",
    calories: 1900,
    protein_g: 140,
    carbs_g: 200,
    fats_g: 60,
    cholesterol_mg: 200,
    fibre_g: 30,
    location: "",
    ...over,
  };
}

describe("midweekDaysFromLogs / weekPlanForDay", () => {
  it("buckets only Mon–Thu of the week the day falls in", () => {
    const days = midweekDaysFromLogs(
      [log(MON), log(THU), log(SAT), log("2026-11-30")],
      FRI,
      "UTC",
    );
    expect(days.map((d) => d.logged)).toEqual([true, false, false, true]);
    expect(days[0].calories).toBe(1900);
    // Saturday and the prior week are outside the Mon–Thu window.
    expect(days.reduce((n, d) => n + d.calories, 0)).toBe(3800);
  });

  it("resolves a Friday straight from the logs", () => {
    // Four logged Mon–Thu days at 1,900 kcal = 7,600, under the 8,324 budget.
    const logs = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"].map((d) => log(d));
    const plan = weekPlanForDay({
      dayKey: FRI,
      base: DEFAULT_GOALS,
      policy: ON,
      logs,
      tz: "UTC",
    });
    expect(plan.fridayMode).toBe("relaxed");
    expect(plan.assessment?.calories).toBe(7600);
    expect(plan.goals.calories).toEqual({ min: 2043, max: 2497 });
  });

  it("does not read the logs at all when the split is off", () => {
    const plan = weekPlanForDay({
      dayKey: FRI,
      base: DEFAULT_GOALS,
      policy: DEFAULT_WEEK_SPLIT,
      logs: [log(MON)],
      tz: "UTC",
    });
    expect(plan.goals).toBe(DEFAULT_GOALS);
    expect(plan.assessment).toBeNull();
  });
});

describe("normalizeWeekSplit", () => {
  it("defaults anything that is not an object", () => {
    expect(normalizeWeekSplit(null)).toEqual(DEFAULT_WEEK_SPLIT);
    expect(normalizeWeekSplit("nonsense")).toEqual(DEFAULT_WEEK_SPLIT);
    expect(normalizeWeekSplit(undefined)).toEqual(DEFAULT_WEEK_SPLIT);
  });

  it("clamps every field into its documented range", () => {
    const wild = normalizeWeekSplit({
      enabled: true,
      weekendBoostPct: 900,
      calorieThresholdPct: -4,
      proteinThresholdPct: 1000,
      minLoggedDays: 99,
    });
    expect(wild).toEqual({
      enabled: true,
      weekendBoostPct: WEEK_SPLIT_LIMITS.weekendBoostPct.max,
      calorieThresholdPct: WEEK_SPLIT_LIMITS.calorieThresholdPct.min,
      proteinThresholdPct: WEEK_SPLIT_LIMITS.proteinThresholdPct.max,
      minLoggedDays: WEEK_SPLIT_LIMITS.minLoggedDays.max,
    });
  });

  it("rounds, treats a non-numeric field as the default, and only `true` enables", () => {
    const n = normalizeWeekSplit({
      enabled: "yes",
      weekendBoostPct: 22.6,
      calorieThresholdPct: "abc",
      minLoggedDays: null,
    });
    expect(n.enabled).toBe(false);
    expect(n.weekendBoostPct).toBe(23);
    expect(n.calorieThresholdPct).toBe(DEFAULT_WEEK_SPLIT.calorieThresholdPct);
    // null coerces to 0, which is a legal minLoggedDays.
    expect(n.minLoggedDays).toBe(0);
  });
});

describe("week pacing is unaffected by the split", () => {
  // The reason `computeWeekPacing` needed no changes: the split moves calories
  // between days but never changes `bound × 7`.
  it("paces against the same weekly target with the split on or off", () => {
    const totals = { calories: 9000, protein_g: 600, carbs_g: 900, fats_g: 250, cholesterol_mg: 900, fibre_g: 120 };
    const off = computeWeekPacing(totals, DEFAULT_GOALS, 5, 2);
    const { weekday, weekend } = splitGoals(DEFAULT_GOALS, ON);
    const weeklyFromSplit = weekday.calories.max * 5 + weekend.calories.max * 2;
    const cal = off.find((i) => i.macro.key === "calories")!;
    expect(cal.weeklyTarget).toBe(DEFAULT_GOALS.calories.max * 7);
    expect(Math.abs(cal.weeklyTarget - weeklyFromSplit)).toBeLessThanOrEqual(7);
  });
});
