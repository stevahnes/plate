import { MACROS, type MacroMeta } from "./macros";
import { formatNumber } from "./utils";
import type { Goals, MacroTotals } from "./types";

/**
 * Week-pacing insights. For each tracked macro we compare what's been eaten so
 * far this week against where the user *should* be by now — the daily goal bound
 * pro-rated across the days elapsed — and flag the ones drifting off track:
 *  - ceiling macros on pace to exceed the weekly budget  → "watch"
 *  - floor macros falling behind the weekly target       → "push"
 * Everything else is "ok". This module is pure: the caller supplies the week's
 * totals and the (timezone-dependent) day counts.
 */
export type InsightKind = "watch" | "push" | "ok";

export interface MacroInsight {
  macro: MacroMeta;
  kind: InsightKind;
  /** Total of this macro logged so far this week. */
  used: number;
  /** Where a perfectly-paced week would be by now (bound × daysElapsed). */
  expectedByNow: number;
  /** The full-week target (bound × 7). */
  weeklyTarget: number;
  /** used / weeklyTarget — fill fraction for a week bar (0..1+). */
  weekRatio: number;
  /** expectedByNow / weeklyTarget — the "where you should be" marker (0..1). */
  paceRatio: number;
  /** Magnitude of the drift, for ranking (0 when on track). */
  severity: number;
  /** Suggested per-remaining-day amount to get/stay on track. */
  perDay: number;
  /** Plain-language next action (empty when on track). */
  action: string;
}

/** Tolerance band before a drift is worth flagging (±8%). */
const TOL = 0.08;

export function computeWeekPacing(
  weekTotals: MacroTotals,
  goals: Goals,
  daysElapsed: number,
  daysLeft: number,
): MacroInsight[] {
  const safeElapsed = Math.max(1, daysElapsed);
  const safeLeft = Math.max(1, daysLeft);
  const plural = (n: number) => (n === 1 ? "day" : "days");

  const out: MacroInsight[] = [];

  for (const macro of MACROS) {
    const range = goals[macro.key];
    const isFloor = macro.kind === "floor";
    // Floors are judged against the min; ceilings and the calorie band against the max.
    const bound = isFloor ? range.min : range.max;
    if (!bound || bound <= 0) continue; // no goal on the relevant side → nothing to pace

    const used = Math.round(weekTotals[macro.key]);
    const weeklyTarget = bound * 7;
    const expectedByNow = bound * safeElapsed;

    let kind: InsightKind = "ok";
    let severity = 0;
    let perDay = 0;
    let action = "";

    if (isFloor) {
      if (used < expectedByNow * (1 - TOL)) {
        kind = "push";
        severity = (expectedByNow - used) / expectedByNow;
        perDay = Math.round(Math.max(0, weeklyTarget - used) / safeLeft);
        action = `Behind pace — aim ~${formatNumber(perDay)} ${macro.unit}/day for the last ${safeLeft} ${plural(safeLeft)}.`;
      }
    } else if (used > expectedByNow * (1 + TOL)) {
      kind = "watch";
      severity = (used - expectedByNow) / expectedByNow;
      const remaining = weeklyTarget - used;
      perDay = Math.round(remaining / safeLeft);
      action =
        remaining <= 0
          ? `Already over the weekly budget — ease off ${macro.label.toLowerCase()}.`
          : `On pace to exceed — keep ≤ ${formatNumber(perDay)} ${macro.unit}/day for the last ${safeLeft} ${plural(safeLeft)}.`;
    }

    out.push({
      macro,
      kind,
      used,
      expectedByNow,
      weeklyTarget,
      weekRatio: weeklyTarget > 0 ? used / weeklyTarget : 0,
      paceRatio: weeklyTarget > 0 ? expectedByNow / weeklyTarget : 0,
      severity,
      perDay,
      action,
    });
  }

  // Most urgent first; on-track macros (severity 0) sink to the bottom.
  return out.sort((a, b) => b.severity - a.severity);
}
