import { clamp, formatNumber } from "./utils";
import type { GoalKind } from "./macros";
import type { GoalRange } from "./types";

export type GoalStatusKind = "none" | "under" | "good" | "over";

export interface GoalEvaluation {
  kind: GoalStatusKind;
  hasMin: boolean;
  hasMax: boolean;
  /** Denominator used for a progress fill: ceiling if set, else floor. */
  denom: number;
  /** Fill fraction 0..1 against `denom`. */
  pct: number;
  /** Position 0..1 of the floor marker along a 0..denom track, or null. */
  floorMarkerPct: number | null;
  /** Amount still needed to reach the floor (0 when met or no floor). */
  toFloor: number;
  /** Amount over the ceiling (0 when within or no ceiling). */
  overBy: number;
  /** Headroom remaining before the ceiling (0 when no ceiling or already over). */
  toCeiling: number;
}

/** Pure evaluation of a consumed value against a floor/ceiling range. */
export function evaluateGoal(value: number, range: GoalRange): GoalEvaluation {
  const min = range.min > 0 ? range.min : 0;
  const max = range.max > 0 ? range.max : 0;
  const hasMin = min > 0;
  const hasMax = max > 0;

  const denom = hasMax ? max : hasMin ? min : 0;
  const pct = denom > 0 ? clamp(value / denom, 0, 1) : 0;
  const floorMarkerPct = hasMin && hasMax ? clamp(min / max, 0, 1) : null;

  const overBy = hasMax && value > max ? Math.round(value - max) : 0;
  const toFloor = hasMin && value < min ? Math.round(min - value) : 0;
  const toCeiling = hasMax && value <= max ? Math.round(max - value) : 0;

  let kind: GoalStatusKind;
  if (!hasMin && !hasMax) kind = "none";
  else if (overBy > 0) kind = "over";
  else if (toFloor > 0) kind = "under";
  else kind = "good";

  return { kind, hasMin, hasMax, denom, pct, floorMarkerPct, toFloor, overBy, toCeiling };
}

/**
 * Short caption describing where the value sits relative to its range,
 * e.g. "32 g to floor", "In range", "120 mg over".
 */
export function goalCaption(value: number, range: GoalRange, unit: string): string {
  const e = evaluateGoal(value, range);
  switch (e.kind) {
    case "none":
      return "No goal set";
    case "over":
      return `${formatNumber(e.overBy)} ${unit} over`;
    case "under":
      return `${formatNumber(e.toFloor)} ${unit} to floor`;
    case "good":
      if (e.hasMin && e.hasMax) return "In range";
      if (e.hasMin) return "Floor reached";
      return `${formatNumber(e.toCeiling)} ${unit} left`;
  }
}

/** Compact human label for a range, e.g. "1,800–2,200", "≥ 140", "≤ 300". */
export function formatGoalRange(range: GoalRange, unit?: string): string {
  const hasMin = range.min > 0;
  const hasMax = range.max > 0;
  const u = unit ? ` ${unit}` : "";
  if (hasMin && hasMax) return `${formatNumber(range.min)}–${formatNumber(range.max)}${u}`;
  if (hasMin) return `≥ ${formatNumber(range.min)}${u}`;
  if (hasMax) return `≤ ${formatNumber(range.max)}${u}`;
  return "No goal";
}

/** The bound that best represents this macro for single-number contexts. */
export function primaryBound(range: GoalRange, kind: GoalKind): number {
  if (kind === "floor") return range.min || range.max;
  return range.max || range.min;
}
