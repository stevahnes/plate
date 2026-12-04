import { describe, expect, it } from "vitest";
import { evaluateGoal, formatGoalRange, goalCaption, primaryBound } from "./goals";

describe("evaluateGoal", () => {
  it("reports 'none' when no bounds are set", () => {
    const e = evaluateGoal(100, { min: 0, max: 0 });
    expect(e.kind).toBe("none");
    expect(e.denom).toBe(0);
  });

  it("reports 'under' below a floor", () => {
    const e = evaluateGoal(100, { min: 140, max: 0 });
    expect(e.kind).toBe("under");
    expect(e.toFloor).toBe(40);
  });

  it("reports 'good' at/above a floor with no ceiling", () => {
    expect(evaluateGoal(140, { min: 140, max: 0 }).kind).toBe("good");
    expect(evaluateGoal(200, { min: 140, max: 0 }).kind).toBe("good");
  });

  it("reports 'over' above a ceiling and computes overBy", () => {
    const e = evaluateGoal(400, { min: 0, max: 300 });
    expect(e.kind).toBe("over");
    expect(e.overBy).toBe(100);
  });

  it("computes headroom below a ceiling and floor marker in a band", () => {
    const e = evaluateGoal(200, { min: 0, max: 300 });
    expect(e.kind).toBe("good");
    expect(e.toCeiling).toBe(100);

    const band = evaluateGoal(2000, { min: 1800, max: 2200 });
    expect(band.kind).toBe("good");
    expect(band.floorMarkerPct).toBe(1800 / 2200);
  });

  it("clamps pct to 0..1", () => {
    expect(evaluateGoal(500, { min: 0, max: 300 }).pct).toBe(1);
  });
});

describe("goalCaption", () => {
  it("covers every status", () => {
    expect(goalCaption(100, { min: 0, max: 0 }, "g")).toBe("No goal set");
    expect(goalCaption(400, { min: 0, max: 300 }, "mg")).toBe("100 mg over");
    expect(goalCaption(100, { min: 140, max: 0 }, "g")).toBe("40 g to floor");
    expect(goalCaption(2000, { min: 1800, max: 2200 }, "kcal")).toBe("In range");
    expect(goalCaption(140, { min: 140, max: 0 }, "g")).toBe("Floor reached");
    expect(goalCaption(200, { min: 0, max: 300 }, "g")).toBe("100 g left");
  });
});

describe("formatGoalRange", () => {
  it("formats bands, floors, ceilings, and none", () => {
    expect(formatGoalRange({ min: 1800, max: 2200 }, "kcal")).toBe("1,800–2,200 kcal");
    expect(formatGoalRange({ min: 140, max: 0 }, "g")).toBe("≥ 140 g");
    expect(formatGoalRange({ min: 0, max: 300 }, "mg")).toBe("≤ 300 mg");
    expect(formatGoalRange({ min: 0, max: 0 })).toBe("No goal");
  });
});

describe("primaryBound", () => {
  it("prefers the kind-relevant bound", () => {
    expect(primaryBound({ min: 140, max: 0 }, "floor")).toBe(140);
    expect(primaryBound({ min: 0, max: 300 }, "ceiling")).toBe(300);
    expect(primaryBound({ min: 140, max: 500 }, "floor")).toBe(140);
    expect(primaryBound({ min: 140, max: 500 }, "ceiling")).toBe(500);
  });

  it("falls back to the opposite bound when the preferred one is zero", () => {
    expect(primaryBound({ min: 0, max: 500 }, "floor")).toBe(500);
    expect(primaryBound({ min: 140, max: 0 }, "ceiling")).toBe(140);
  });
});