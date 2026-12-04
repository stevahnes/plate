"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useIsClient } from "@/components/client-only";
import {
  CalendarRange,
  Check,
  ChevronDown,
  Loader2,
  RefreshCw,
  Sparkles,
  Target,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Markdown } from "@/components/markdown";
import { generateWeeklyReview } from "@/app/actions/weekly";
import { saveGoals, type GoalsInput } from "@/app/actions/goals";
import { MACROS } from "@/lib/macros";
import { formatGoalRange } from "@/lib/goals";
import { addDaysKey, completedWeekStart } from "@/lib/weekly";
import { cn, formatNumber } from "@/lib/utils";
import { GoalChat } from "@/components/weekly/goal-chat";
import { CoachFeedbackControls } from "@/components/coach-feedback";
import type {
  Goals,
  WeeklyFocusMetric,
  WeeklyReview,
  WeeklySnippet,
  WeeklyStats,
} from "@/lib/types";

/** "Nov 17 – 23" (or "Nov 29 – Dec 5" across a month). */
function formatWeekRange(weekStart: string): string {
  const end = addDaysKey(weekStart, 6);
  const [sy, sm, sd] = weekStart.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  const start = new Date(Date.UTC(sy, sm - 1, sd));
  const finish = new Date(Date.UTC(ey, em - 1, ed));
  const mo = (d: Date) => d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  if (sm === em) return `${mo(start)} ${sd} – ${ed}`;
  return `${mo(start)} ${sd} – ${mo(finish)} ${ed}`;
}

const SNIPPET_STATUS: Record<WeeklySnippet["status"], string> = {
  good: "text-primary",
  warn: "text-warn",
  bad: "text-destructive",
  neutral: "text-muted-foreground",
};

export function WeeklyReviewView({
  reviews: initialReviews,
  goals,
  isEditor,
  aiConfigured,
  activeFocus,
}: {
  reviews: WeeklyReview[];
  goals: Goals;
  isEditor: boolean;
  aiConfigured: boolean;
  activeFocus: WeeklyFocusMetric | null;
}) {
  const isClient = useIsClient();
  const [reviews, setReviews] = useState<WeeklyReview[]>(initialReviews);
  const [selectedWeek, setSelectedWeek] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noData, setNoData] = useState(false);
  // Weeks we've already tried to auto-generate, so a no-data week isn't retried.
  const attempted = useRef<Set<string>>(new Set());

  // Timezone + the default (latest completed) week are client-only, derived
  // during render after mount — no setState-in-effect.
  const tz = isClient ? Intl.DateTimeFormat().resolvedOptions().timeZone : null;
  const defaultWeek = tz ? completedWeekStart(new Date(), tz) : null;
  const week = selectedWeek ?? defaultWeek;

  const current = useMemo(
    () => reviews.find((r) => r.week_start === week) ?? null,
    [reviews, week],
  );

  // Lazy generation: if the selected (latest completed) week has no review yet
  // and we can make one, generate it on first visit.
  useEffect(() => {
    if (!week || !tz || current || generating) return;
    if (!isEditor || !aiConfigured) return;
    if (attempted.current.has(week)) return;
    attempted.current.add(week);
    void runGenerate(week, tz);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [week, tz, current, isEditor, aiConfigured]);

  async function runGenerate(weekStart: string, zone: string) {
    setGenerating(true);
    setError(null);
    setNoData(false);
    try {
      const res = await generateWeeklyReview({ weekStart, tz: zone });
      if (res.ok && res.review) {
        setReviews((prev) => [
          res.review as WeeklyReview,
          ...prev.filter((r) => r.week_start !== weekStart),
        ]);
      } else if (res.reason === "no_data") {
        setNoData(true);
      } else {
        setError(res.error ?? "Couldn't generate the review.");
      }
    } catch {
      setError("Something went wrong generating the review.");
    } finally {
      setGenerating(false);
    }
  }

  // Selector options: every reviewed week plus the latest completed week.
  const weekOptions = useMemo(() => {
    const set = new Set(reviews.map((r) => r.week_start));
    if (week) set.add(week);
    if (tz) set.add(completedWeekStart(new Date(), tz));
    return [...set].sort((a, b) => (a < b ? 1 : -1));
  }, [reviews, week, tz]);

  if (!week) {
    return <ReviewSkeleton />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarRange className="size-4 text-muted-foreground" />
          <Select
            value={week}
            onChange={(e) => {
              setSelectedWeek(e.target.value);
              setError(null);
              setNoData(false);
            }}
            className="w-auto"
          >
            {weekOptions.map((w) => (
              <option key={w} value={w}>
                {formatWeekRange(w)}
              </option>
            ))}
          </Select>
        </div>
        {isEditor && aiConfigured && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => tz && runGenerate(week, tz)}
            disabled={generating}
          >
            {generating ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            {current ? "Regenerate" : "Generate"}
          </Button>
        )}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {generating && !current ? (
        <ReviewSkeleton />
      ) : current ? (
        <ReviewContent review={current} goals={goals} isEditor={isEditor} />
      ) : noData ? (
        <EmptyState
          title="Nothing logged that week"
          body="There aren't enough meals in this week to review. Log your meals and check back."
        />
      ) : !aiConfigured ? (
        <EmptyState
          title="AI isn't configured"
          body="Set OPENAI_API_KEY to generate weekly reviews."
        />
      ) : !isEditor ? (
        <EmptyState
          title="No review yet"
          body="This week hasn't been reviewed yet. Ask an editor to generate it."
        />
      ) : (
        <EmptyState title="No review yet" body="Generate this week's review to get started." />
      )}

      {isEditor && aiConfigured && (
        <GoalChat goals={goals} currentFocus={activeFocus} />
      )}
    </div>
  );
}

function ReviewContent({
  review,
  goals,
  isEditor,
}: {
  review: WeeklyReview;
  goals: Goals;
  isEditor: boolean;
}) {
  return (
    <div className="space-y-6">
      {/* TL;DR — headline + snippet cards */}
      <div className="bg-brand-soft shadow-glow rounded-xl border border-primary/20 p-4">
        <div className="flex items-start gap-2">
          <Sparkles className="mt-0.5 size-5 shrink-0 text-primary" />
          <p className="text-base font-semibold leading-snug">{review.headline}</p>
        </div>
      </div>

      {review.snippets.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {review.snippets.map((s, i) => (
            <Card key={i}>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <p className="mt-1 text-lg font-semibold tabular-nums">{s.value}</p>
                {s.delta && (
                  <p className={cn("text-xs", SNIPPET_STATUS[s.status] ?? "text-muted-foreground")}>
                    {s.delta}
                  </p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* This week's focus */}
      <Card className="bg-brand-soft border-primary/30">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Target className="size-4 text-primary" />
            This week&apos;s focus
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          <p className="font-medium">{review.focus_headline}</p>
          <p className="text-sm text-muted-foreground">{review.focus_detail}</p>
          {review.focus_metric.type !== "none" && (
            <p className="pt-1 text-xs text-muted-foreground">
              Tracked on your dashboard:{" "}
              <span className="font-medium text-foreground">
                {review.focus_metric.label}{" "}
                {review.focus_metric.direction === "at_most"
                  ? "≤"
                  : review.focus_metric.direction === "at_least"
                    ? "≥"
                    : "~"}{" "}
                {formatNumber(review.focus_metric.target)} {review.focus_metric.unit}
              </span>
            </p>
          )}
          <div className="border-t border-primary/15 pt-2">
            <CoachFeedbackControls
              key={review.id}
              source="weekly"
              headline={review.headline}
              suggestion={`${review.focus_headline} — ${review.focus_detail}`}
              context={review.week_start}
            />
          </div>
        </CardContent>
      </Card>

      {/* Proposed target changes */}
      {review.proposed_goals && (
        <ProposedGoals
          proposed={review.proposed_goals}
          current={goals}
          rationale={review.goals_rationale}
          canApply={isEditor}
        />
      )}

      {/* Concise recap — wins, what cost you, one note */}
      <Recap review={review} />

      {/* Deterministic daily table (collapsed by default to keep the recap short) */}
      {review.stats && <DailyTable stats={review.stats} />}
    </div>
  );
}

function Recap({ review }: { review: WeeklyReview }) {
  const hasStructured =
    review.wins.length > 0 || review.watch_outs.length > 0 || Boolean(review.note);

  // Older reviews were stored as long-form markdown — fall back to that.
  if (!hasStructured) {
    if (!review.body_markdown) return null;
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Recap</CardTitle>
        </CardHeader>
        <CardContent>
          <Markdown>{review.body_markdown}</Markdown>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        {review.wins.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              What went well
            </p>
            <ul className="space-y-1.5">
              {review.wins.map((w, i) => (
                <li key={i} className="flex items-start gap-2 text-sm">
                  <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {review.watch_outs.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              What cost you
            </p>
            <ul className="space-y-1.5">
              {review.watch_outs.map((w, i) => (
                <li key={i} className="flex items-start justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-start gap-2">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-warn" />
                    <span className="min-w-0">{w.item}</span>
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{w.note}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {review.note && (
          <p className="flex items-start gap-2 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
            <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>{review.note}</span>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function ProposedGoals({
  proposed,
  current,
  rationale,
  canApply,
}: {
  proposed: Goals;
  current: Goals;
  rationale: string;
  canApply: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [applied, setApplied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const changed = MACROS.filter((m) => {
    const a = current[m.key];
    const b = proposed[m.key];
    return a.min !== b.min || a.max !== b.max;
  });

  if (changed.length === 0) return null;

  function apply() {
    setError(null);
    const payload = Object.fromEntries(
      MACROS.map((m) => [m.key, { min: proposed[m.key].min, max: proposed[m.key].max }]),
    ) as GoalsInput;
    startTransition(async () => {
      try {
        const res = await saveGoals(payload);
        if (res.ok) setApplied(true);
        else setError(res.error ?? "Couldn't apply the targets.");
      } catch (err) {
        console.error("saveGoals failed", err);
        setError(err instanceof Error ? err.message : "Couldn't apply the targets.");
      }
    });
  }

  return (
    <Card className="border-warn/40">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Suggested target update</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {rationale && <p className="text-sm text-muted-foreground">{rationale}</p>}
        <div className="divide-y rounded-lg border">
          {changed.map((m) => (
            <div key={m.key} className="flex items-center justify-between gap-3 p-3 text-sm">
              <span className="flex items-center gap-2 font-medium">
                <span className="size-2.5 rounded-full" style={{ backgroundColor: m.color }} />
                {m.label}
              </span>
              <span className="flex items-center gap-2 tabular-nums">
                <span className="text-muted-foreground line-through">
                  {formatGoalRange(current[m.key], m.unit)}
                </span>
                <span aria-hidden>→</span>
                <span className="font-medium">{formatGoalRange(proposed[m.key], m.unit)}</span>
              </span>
            </div>
          ))}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {canApply ? (
          <div className="flex items-center gap-3">
            <Button onClick={apply} disabled={pending || applied} size="sm">
              {pending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Check className="size-4" />
              )}
              {applied ? "Applied" : "Apply these targets"}
            </Button>
            {applied && <span className="text-sm font-medium text-primary">Goals updated</span>}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Unlock with the edit passcode to apply these targets.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function DailyTable({ stats }: { stats: WeeklyStats }) {
  return (
    <Card>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between p-5 [&::-webkit-details-marker]:hidden">
          <span className="text-base font-semibold">Daily breakdown</span>
          <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="px-0 pb-2">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="px-4 py-2 text-left font-medium">Day</th>
                <th className="px-3 py-2 text-right font-medium">Cal</th>
                <th className="px-3 py-2 text-right font-medium">Protein</th>
                <th className="px-3 py-2 text-right font-medium">Carbs</th>
                <th className="px-3 py-2 text-right font-medium">Fat</th>
                <th className="px-4 py-2 text-right font-medium">Fibre</th>
              </tr>
            </thead>
            <tbody>
              {stats.days.map((d) => (
                <tr key={d.date} className="border-b last:border-0">
                  <td className="px-4 py-2 font-medium">{d.label}</td>
                  {d.logged ? (
                    <>
                      <td className="px-3 py-2 text-right tabular-nums">{formatNumber(d.calories)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatNumber(d.protein_g)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatNumber(d.carbs_g)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatNumber(d.fats_g)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{formatNumber(d.fibre_g)}</td>
                    </>
                  ) : (
                    <td colSpan={5} className="px-3 py-2 text-right text-xs text-muted-foreground">
                      not logged
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            </table>
          </div>
        </div>
      </details>
    </Card>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-xl border border-dashed py-12 text-center">
      <p className="font-medium">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{body}</p>
    </div>
  );
}

export function ReviewSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-20 w-full animate-pulse rounded-xl bg-muted" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
      <div className="h-28 w-full animate-pulse rounded-xl bg-muted" />
      <div className="h-48 w-full animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
