import { describe, expect, it } from "vitest";
import { computeWeekPacing } from "./insights";
import { DEFAULT_GOALS, EMPTY_TOTALS } from "./types";

function kindFor(weekTotals: typeof EMPTY_TOTALS, daysElapsed: number) {
  const ins = computeWeekPacing(weekTotals, DEFAULT_GOALS, daysElapsed, 7 - daysElapsed);
  return {
    all: ins,
    find: (key: string) => ins.find((i) => i.macro.key === key),
  };
}

describe("computeWeekPacing", () => {
  it("flags floors that are behind as 'push' and ceilings exceeded as 'watch'", () => {
    const { find } = kindFor({ ...EMPTY_TOTALS, fats_g: 200 }, 1);

    expect(find("protein_g")?.kind).toBe("push"); // floor 0 vs bound 140
    expect(find("fibre_g")?.kind).toBe("push"); // floor 0 vs bound 30
    expect(find("fats_g")?.kind).toBe("watch"); // ceiling 200 > 70·1.08
    expect(find("calories")?.kind).toBe("ok"); // band only watches on exceed
  });

  it("reports on-track when within tolerance", () => {
    const { all } = kindFor(
      {
        calories: 2200,
        protein_g: 140,
        carbs_g: 250,
        fats_g: 70,
        cholesterol_mg: 300,
        fibre_g: 30,
      },
      1,
    );
    expect(all.every((i) => i.kind === "ok")).toBe(true);
  });

  it("sorts by severity descending (most urgent first)", () => {
    const { all } = kindFor({ ...EMPTY_TOTALS, fats_g: 200 }, 1);
    const severities = all.map((i) => i.severity);
    expect([...severities].sort((a, b) => b - a)).toEqual(severities);
  });

  it("computes a per-day action for a flagged floor", () => {
    const { find } = kindFor({ ...EMPTY_TOTALS, protein_g: 60 }, 2);
    const protein = find("protein_g");
    expect(protein?.kind).toBe("push");
    expect(protein?.perDay).toBeGreaterThan(0);
    expect(protein?.action.length).toBeGreaterThan(0);
  });

  it("skips macros with no bound on the relevant side", () => {
    const ins = computeWeekPacing(
      EMPTY_TOTALS,
      { ...DEFAULT_GOALS, cholesterol_mg: { min: 0, max: 0 } },
      1,
      6,
    );
    expect(ins.find((i) => i.macro.key === "cholesterol_mg")).toBeUndefined();
  });

  it("says 'already over budget' when a ceiling already exceeds the week", () => {
    const { find } = kindFor({ ...EMPTY_TOTALS, fats_g: 600 }, 1);
    expect(find("fats_g")?.kind).toBe("watch");
    expect(find("fats_g")?.action).toContain("Already over the weekly budget");
  });
});