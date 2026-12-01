"use client";

import Link from "next/link";
import { AlertTriangle, CalendarRange, Check, Flame, Plus, TrendingDown } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useIsClient } from "@/components/client-only";
import { computeWeekPacing, type MacroInsight } from "@/lib/insights";
import { currentWeekStart, dayKey, logsInWeek, weekDayKeys } from "@/lib/weekly";
import { logsOnLocalDay, sumTotals } from "@/lib/nutrition";
import { evaluateGoal, type GoalEvaluation } from "@/lib/goals";
import { cn, formatNumber, toDateKey } from "@/lib/utils";
import type { Goals, MealLog } from "@/lib/types";

interface Derived {
  insights: MacroInsight[];
  calEval: GoalEvaluation;
}

/** Week pacing + today's remaining calories — all timezone-dependent, so client-only. */
function computeDerived(logs: MealLog[], goals: Goals): Derived {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const cw = currentWeekStart(new Date(), tz);
  const keys = weekDayKeys(cw);
  const idx = keys.indexOf(dayKey(new Date(), tz));
  const daysElapsed = idx >= 0 ? idx + 1 : 7;
  const daysLeft = idx >= 0 ? 7 - idx : 1; // remaining days, including today

  const weekTotals = sumTotals(logsInWeek(logs, cw, tz));
  const insights = computeWeekPacing(weekTotals, goals, daysElapsed, daysLeft);

  const todayTotals = sumTotals(logsOnLocalDay(logs, toDateKey()));
  const calEval = evaluateGoal(todayTotals.calories, goals.calories);

  return { insights, calEval };
}

/**
 * The Home centerpiece: a week-aware "what to focus on now" panel. It surfaces
 * only the macros drifting off their pro-rated pace (ceilings on track to exceed,
 * floors falling behind), ranked most-urgent first, plus a slim "remaining today"
 * strip. When nothing needs attention it shows a positive all-clear state.
 */
export function PrioritiesPanel({ logs, goals }: { logs: MealLog[]; goals: Goals }) {
  const isClient = useIsClient();
  const derived = isClient ? computeDerived(logs, goals) : null;
  const flagged = derived ? derived.insights.filter((i) => i.kind !== "ok") : [];

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarRange className="size-4 text-primary" />
          This week
          {derived && flagged.length > 0 && (
            <span className="ml-auto text-sm font-normal text-muted-foreground">
              {flagged.length} to focus on
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {!derived ? (
          <PacingSkeletonRows />
        ) : flagged.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg bg-brand-soft p-3 text-sm">
            <Check className="size-4 shrink-0 text-primary" />
            <span>Everything on track this week — nice work.</span>
          </div>
        ) : (
          <ul className="space-y-3.5">
            {flagged.map((i) => (
              <InsightRow key={i.macro.key} insight={i} />
            ))}
          </ul>
        )}

        {derived && <TodayStrip calEval={derived.calEval} />}
      </CardContent>
    </Card>
  );
}

function InsightRow({ insight }: { insight: MacroInsight }) {
  const { macro, kind, used, weeklyTarget, weekRatio, paceRatio, action } = insight;
  const Icon = kind === "watch" ? AlertTriangle : TrendingDown;
  const textClass =
    kind === "watch" ? "text-destructive" : "text-amber-600 dark:text-amber-400";
  const barClass = kind === "watch" ? "bg-destructive" : "bg-amber-500";
  const pct = Math.min(100, Math.max(0, weekRatio * 100));
  const markerPct = Math.min(100, Math.max(0, paceRatio * 100));

  return (
    <li className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="flex items-center gap-1.5 font-medium">
          <Icon className={cn("size-4 shrink-0", textClass)} />
          <span style={{ color: macro.color }}>{macro.label}</span>
        </span>
        <span className="shrink-0 tabular-nums text-muted-foreground">
          {formatNumber(used)} / {formatNumber(weeklyTarget)} {macro.unit} this wk
        </span>
      </div>
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full transition-all", barClass)} style={{ width: `${pct}%` }} />
        <span
          className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 rounded-full bg-foreground/70"
          style={{ left: `${markerPct}%` }}
          aria-hidden
          title="Where you should be by now"
        />
      </div>
      <p className={cn("text-xs", textClass)}>{action}</p>
    </li>
  );
}

function TodayStrip({ calEval }: { calEval: GoalEvaluation }) {
  let text: string;
  if (!calEval.hasMax) text = "Logged so far today";
  else if (calEval.overBy > 0) text = `${formatNumber(calEval.overBy)} kcal over today`;
  else text = `${formatNumber(calEval.toCeiling)} kcal left today`;

  return (
    <div className="flex items-center justify-between gap-3 border-t pt-3">
      <span className="flex items-center gap-2 text-sm tabular-nums">
        <Flame className="size-4 shrink-0 text-[var(--calories)]" />
        {text}
      </span>
      <div className="flex items-center gap-3">
        <Link href="/log" className="text-xs font-medium text-primary hover:underline">
          Open log
        </Link>
        <Button asChild size="sm" variant="outline">
          <Link href="/add?from=%2F">
            <Plus className="size-4" />
            Log
          </Link>
        </Button>
      </div>
    </div>
  );
}

function PacingSkeletonRows() {
  return (
    <div className="space-y-3.5">
      {[0, 1].map((i) => (
        <div key={i} className="space-y-1.5">
          <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
          <div className="h-2 w-full animate-pulse rounded-full bg-muted" />
          <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}

/** Placeholder matching the panel's card footprint for the page Suspense boundary. */
export function PrioritiesSkeleton() {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarRange className="size-4 text-primary" />
          This week
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <PacingSkeletonRows />
        <div className="flex items-center justify-between gap-3 border-t pt-3">
          <div className="h-4 w-28 animate-pulse rounded bg-muted" />
          <div className="h-8 w-16 animate-pulse rounded bg-muted" />
        </div>
      </CardContent>
    </Card>
  );
}
