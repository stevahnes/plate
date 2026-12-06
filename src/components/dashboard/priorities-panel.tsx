"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarRange,
  Check,
  Flame,
  Loader2,
  Plus,
  Sparkles,
  Sun,
  TrendingDown,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Markdown } from "@/components/markdown";
import { CoachFeedbackControls } from "@/components/coach-feedback";
import { useIsClient } from "@/components/client-only";
import { MacroRing, MacroBar } from "@/components/macro-ring";
import { LogWorkout } from "@/components/dashboard/log-workout";
import { computeWeekPacing, type MacroInsight } from "@/lib/insights";
import { currentStage, situationKey } from "@/lib/day-stage";
import { getStageCoaching } from "@/app/actions/coach";
import { currentWeekStart, dayKey, dayKeyForLog, logsInWeek, weekDayKeys } from "@/lib/weekly";
import { logsOnLocalDay, sumTotals } from "@/lib/nutrition";
import { evaluateGoal, type GoalEvaluation } from "@/lib/goals";
import { weekPlanForDay, type EffectiveDayGoals } from "@/lib/week-plan";
import { WeekPlanBadge } from "@/components/week-plan-badge";
import { MACROS } from "@/lib/macros";
import { cn, dateKeyInZone, formatNumber, toDateKey } from "@/lib/utils";
import type { CoachTrigger, Goals, MealLog, WeekSplitPolicy, Workout } from "@/lib/types";

type View = "today" | "week";
const VIEW_KEY = "home-panel-view";

/**
 * The Home centerpiece. A Today | This week toggle in one card: "Today" is a
 * stage-aware daily readout (ring + macro bars + a per-milestone AI nudge + quick
 * logging); "This week" is the pro-rated pacing view. Defaults smartly (Today
 * during the day) and remembers the last pick.
 */
export function PrioritiesPanel({
  logs,
  goals,
  weekSplit,
  workouts,
  logsUnavailable = false,
}: {
  logs: MealLog[];
  goals: Goals;
  /** Weekday/weekend split policy — resolves which targets today is judged against. */
  weekSplit: WeekSplitPolicy;
  workouts: Workout[];
  /** The logs read failed — the day is unknown, not empty. */
  logsUnavailable?: boolean;
}) {
  const isClient = useIsClient();
  const [view, setView] = useState<View>("today");

  // Smart default + remembered choice, applied once after mount (localStorage and
  // local time are client-only, so this can't be a lazy initializer without a
  // hydration mismatch — a single init setState in the effect is the right tool).
  useEffect(() => {
    let resolved: View;
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(VIEW_KEY);
    } catch {}
    if (saved === "today" || saved === "week") {
      resolved = saved;
    } else {
      const h = new Date().getHours();
      resolved = h >= 5 && h < 21 ? "today" : "week";
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time init of a UI pref from client-only sources
    setView(resolved);
  }, []);

  function pick(v: View) {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {}
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-base font-semibold">
            {view === "today" ? (
              <Sun className="size-4 text-primary" />
            ) : (
              <CalendarRange className="size-4 text-primary" />
            )}
            {view === "today" ? "Today" : "This week"}
          </span>
          <div className="inline-flex rounded-lg border bg-card p-0.5 text-xs">
            {(["today", "week"] as View[]).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => pick(v)}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition-colors",
                  view === v
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {v === "today" ? "Today" : "This week"}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {!isClient ? (
          <PacingSkeletonRows />
        ) : view === "today" ? (
          <TodayView
            logs={logs}
            goals={goals}
            weekSplit={weekSplit}
            workouts={workouts}
            logsUnavailable={logsUnavailable}
          />
        ) : (
          <WeekPacing logs={logs} goals={goals} weekSplit={weekSplit} />
        )}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Today                                                               */
/* ------------------------------------------------------------------ */

function TodayView({
  logs,
  goals,
  weekSplit,
  workouts,
  logsUnavailable,
}: {
  logs: MealLog[];
  goals: Goals;
  weekSplit: WeekSplitPolicy;
  workouts: Workout[];
  logsUnavailable: boolean;
}) {
  const { todayLogs, todayWorkouts, totals, stage, trigger, key, plan } = useMemo(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const todayKey = dateKeyInZone(new Date(), tz);
    const todayLogs = logs.filter((l) => dayKeyForLog(l, tz) === todayKey);
    const todayWorkouts = workouts.filter((w) => dayKeyForLog(w, tz) === todayKey);
    const totals = sumTotals(todayLogs);
    const stage = currentStage(new Date(), todayLogs, todayWorkouts);

    const lastMeal = todayLogs.reduce<MealLog | null>((acc, l) => {
      if (!acc) return l;
      return new Date(l.timestamp).getTime() > new Date(acc.timestamp).getTime() ? l : acc;
    }, null);
    const lastWorkout = todayWorkouts.reduce<Workout | null>((acc, w) => {
      if (!acc) return w;
      return new Date(w.timestamp).getTime() > new Date(acc.timestamp).getTime() ? w : acc;
    }, null);

    // The nudge fires on real events only: describe whichever was logged last.
    let trigger: CoachTrigger | null = null;
    const mealT = lastMeal ? new Date(lastMeal.timestamp).getTime() : Number.NEGATIVE_INFINITY;
    const workT = lastWorkout ? new Date(lastWorkout.timestamp).getTime() : Number.NEGATIVE_INFINITY;
    if (lastMeal && mealT >= workT) {
      trigger = { kind: "meal", eventIso: lastMeal.timestamp, mealType: lastMeal.meal_type };
    } else if (lastWorkout) {
      trigger = { kind: "workout", eventIso: lastWorkout.timestamp, workoutType: lastWorkout.type };
    }

    const key = situationKey(
      todayKey,
      todayLogs.length,
      lastMeal?.id ?? "",
      todayWorkouts.length,
      lastWorkout?.id ?? "",
    );
    // Which targets today is actually judged against: tighter Mon–Thu, relaxed
    // Sat–Sun, and a Friday decided from how Mon–Thu went.
    const plan = weekPlanForDay({ dayKey: todayKey, base: goals, policy: weekSplit, logs, tz });
    return { todayLogs, todayWorkouts, totals, stage, trigger, key, plan };
  }, [logs, workouts, goals, weekSplit]);

  const dayGoals = plan.goals;

  const calorieMacro = MACROS[0];
  const secondaryMacros = MACROS.slice(1);

  // Event-driven AI nudge, cached in localStorage per situation. The cache read
  // is derived during render; state is only set in the async callback.
  const cacheKey = `coach-nudge:${key}`;
  const cached = useMemo<{ headline: string; advice: string } | null>(() => {
    try {
      const c = localStorage.getItem(cacheKey);
      return c ? (JSON.parse(c) as { headline: string; advice: string }) : null;
    } catch {
      return null;
    }
  }, [cacheKey]);

  const [fetched, setFetched] = useState<{
    key: string;
    value: { headline: string; advice: string };
  } | null>(null);
  const inFlight = useRef<string | null>(null);

  useEffect(() => {
    if (logsUnavailable) return;      // the day is unknown — don't coach on a guess
    if (cached) return;               // already generated for this situation
    if (fetched?.key === key) return; // already fetched (or failed) this situation
    if (!trigger) return;             // nothing logged yet today — no ghost nudges
    if (inFlight.current === key) return; // StrictMode double-effect guard
    inFlight.current = key;

    let cancelled = false;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    getStageCoaching({ tz, nowIso: new Date().toISOString(), trigger })
      .then((res) => {
        if (cancelled) {
          inFlight.current = null;
          return;
        }
        const value =
          res.ok && res.advice
            ? { headline: res.headline ?? "", advice: res.advice }
            : { headline: "", advice: "" };
        // Negative cache: persist even empty/failed results so this situation
        // doesn't refire on remount/revisit.
        try {
          localStorage.setItem(cacheKey, JSON.stringify(value));
        } catch {}
        setFetched({ key, value });
        inFlight.current = null;
      })
      .catch(() => {
        if (!cancelled) {
          try {
            localStorage.setItem(cacheKey, JSON.stringify({ headline: "", advice: "" }));
          } catch {}
          setFetched({ key, value: { headline: "", advice: "" } });
        }
        inFlight.current = null;
      });
    return () => {
      cancelled = true;
    };
  }, [key, cacheKey, cached, fetched, trigger, logsUnavailable]);

  const nudge = cached ?? (fetched?.key === key ? fetched.value : null);
  const loading = !!trigger && !logsUnavailable && !cached && fetched?.key !== key;

  return (
    <div className="space-y-4">
      {/* Stage headline */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <p className="text-sm">
            <span className="font-semibold">{stage.label}</span>
            {stage.nextMeal && (
              <span className="text-muted-foreground"> · next up: {stage.nextMeal}</span>
            )}
          </p>
          <WeekPlanBadge plan={plan} />
        </div>
        {plan.caption && <p className="text-xs text-muted-foreground">{plan.caption}</p>}
      </div>

      {/* How the day is going — calorie ring + macro bars */}
      {todayLogs.length > 0 ? (
        <div className="grid gap-5 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-6">
          <div className="flex justify-center">
            <MacroRing
              value={totals.calories}
              range={dayGoals.calories}
              label="Eaten"
              unit={calorieMacro.unit}
              color={calorieMacro.color}
              size={140}
              stroke={12}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-x-6">
            {secondaryMacros.map((m) => (
              <MacroBar
                key={m.key}
                value={totals[m.key]}
                range={dayGoals[m.key]}
                label={m.label}
                unit={m.unit}
                color={m.color}
              />
            ))}
          </div>
        </div>
      ) : logsUnavailable ? (
        /* An empty `logs` after a failed read is not an empty day — saying so is
           what makes an intermittent read failure visible instead of silent. */
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <AlertTriangle className="size-4 shrink-0 text-destructive" />
          Couldn&apos;t load today&apos;s meals. Check your connection and refresh.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          Nothing logged yet today — log your first meal to see your progress.
        </p>
      )}

      {/* Event-driven coach nudge */}
      {loading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          Coaching…
        </p>
      ) : nudge && nudge.advice ? (
        <div className="space-y-2 rounded-lg border border-primary/20 bg-brand-soft p-3">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 shrink-0 text-primary" />
            {nudge.headline && <p className="text-sm font-semibold">{nudge.headline}</p>}
          </div>
          <Markdown>{nudge.advice}</Markdown>
          <div className="border-t border-primary/15 pt-2">
            <CoachFeedbackControls
              key={key}
              feedbackKey={key}
              source="stage"
              headline={nudge.headline}
              suggestion={nudge.advice}
              context={stage.id}
            />
          </div>
        </div>
      ) : null}

      {/* Quick actions */}
      <div className="space-y-2 border-t pt-3">
        <LogWorkout todaysWorkouts={todayWorkouts} />
        <div className="flex items-center gap-3">
          <Button asChild size="sm" variant="outline">
            <Link href="/add?from=%2F">
              <Plus className="size-4" />
              Log meal
            </Link>
          </Button>
          <Link href="/log" className="text-xs font-medium text-primary hover:underline">
            Full day log
          </Link>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* This week                                                           */
/* ------------------------------------------------------------------ */

interface WeekDerived {
  insights: MacroInsight[];
  calEval: GoalEvaluation;
  plan: EffectiveDayGoals;
}

function computeWeekDerived(
  logs: MealLog[],
  goals: Goals,
  weekSplit: WeekSplitPolicy,
): WeekDerived {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const cw = currentWeekStart(new Date(), tz);
  const keys = weekDayKeys(cw);
  const today = dayKey(new Date(), tz);
  const idx = keys.indexOf(today);
  const daysElapsed = idx >= 0 ? idx + 1 : 7;
  const daysLeft = idx >= 0 ? 7 - idx : 1;

  const weekTotals = sumTotals(logsInWeek(logs, cw, tz));
  // Pacing is deliberately computed against the BASE goals: the split preserves
  // the weekly budget (bound × 7) exactly, so the week view needs no adjustment.
  const insights = computeWeekPacing(weekTotals, goals, daysElapsed, daysLeft);
  // The today strip, though, is a single day — it gets that day's targets.
  const plan = weekPlanForDay({ dayKey: today, base: goals, policy: weekSplit, logs, tz });
  const calEval = evaluateGoal(
    sumTotals(logsOnLocalDay(logs, toDateKey())).calories,
    plan.goals.calories,
  );
  return { insights, calEval, plan };
}

function WeekPacing({
  logs,
  goals,
  weekSplit,
}: {
  logs: MealLog[];
  goals: Goals;
  weekSplit: WeekSplitPolicy;
}) {
  const { insights, calEval, plan } = computeWeekDerived(logs, goals, weekSplit);
  const flagged = insights.filter((i) => i.kind !== "ok");

  return (
    <div className="space-y-4">
      {flagged.length === 0 ? (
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
      <TodayStrip calEval={calEval} plan={plan} />
    </div>
  );
}

function InsightRow({ insight }: { insight: MacroInsight }) {
  const { macro, kind, used, weeklyTarget, weekRatio, paceRatio, action } = insight;
  const Icon = kind === "watch" ? AlertTriangle : TrendingDown;
  const textClass = kind === "watch" ? "text-destructive" : "text-amber-600 dark:text-amber-400";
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

function TodayStrip({ calEval, plan }: { calEval: GoalEvaluation; plan: EffectiveDayGoals }) {
  let text: string;
  if (!calEval.hasMax) text = "Logged so far today";
  else if (calEval.overBy > 0) text = `${formatNumber(calEval.overBy)} kcal over today`;
  else text = `${formatNumber(calEval.toCeiling)} kcal left today`;

  return (
    <div className="flex items-center justify-between gap-3 border-t pt-3">
      <span className="flex items-center gap-2 text-sm tabular-nums">
        <Flame className="size-4 shrink-0 text-[var(--calories)]" />
        {text}
        <WeekPlanBadge plan={plan} />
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
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-base font-semibold">
            <Sun className="size-4 text-primary" />
            Today
          </span>
          <div className="h-7 w-32 animate-pulse rounded-lg bg-muted" />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <PacingSkeletonRows />
      </CardContent>
    </Card>
  );
}
