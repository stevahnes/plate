"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Clock, MapPin, Plus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MacroRing, MacroBar } from "@/components/macro-ring";
import { MacroInline } from "@/components/macro-pills";
import { DateNav } from "@/components/log/date-nav";
import { DeleteButton } from "@/components/log/delete-button";
import { MEAL_TYPE_META } from "@/lib/meal-types";
import { MACROS } from "@/lib/macros";
import { logsOnLocalDay, sumTotals } from "@/lib/nutrition";
import { weekPlanForDay } from "@/lib/week-plan";
import { WeekPlanBadge } from "@/components/week-plan-badge";
import { MEAL_TYPES, type Goals, type MealLog, type WeekSplitPolicy } from "@/lib/types";
import { formatLocalTime, formatNumber, toDateKey } from "@/lib/utils";

/**
 * The day's meals, grouped by meal type. Runs on the client so "today", the day
 * each log belongs to, and the displayed times all resolve against the device's
 * timezone rather than the server's.
 */
export function DayLog({
  logs,
  goals,
  weekSplit,
  isEditor,
  dateParam,
}: {
  logs: MealLog[];
  goals: Goals;
  /** Weekday/weekend split policy — resolves which targets this day is judged against. */
  weekSplit: WeekSplitPolicy;
  isEditor: boolean;
  dateParam?: string;
}) {
  const activeDate =
    dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : toDateKey();

  const { dayLogs, totals, grouped, plan } = useMemo(() => {
    const dayLogs = logsOnLocalDay(logs, activeDate);
    const totals = sumTotals(dayLogs);
    const grouped = MEAL_TYPES.map((type) => ({
      type,
      items: dayLogs
        .filter((l) => l.meal_type === type)
        .sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1)),
    })).filter((g) => g.items.length > 0);
    // Judged against the day being *viewed*, not today — so paging back to a past
    // Saturday shows the relaxed targets that actually applied to it.
    const plan = weekPlanForDay({
      dayKey: activeDate,
      base: goals,
      policy: weekSplit,
      logs,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    return { dayLogs, totals, grouped, plan };
  }, [logs, activeDate, goals, weekSplit]);

  const addHref = `/add?from=${encodeURIComponent(`/log?date=${activeDate}`)}`;
  const calorieMacro = MACROS[0];
  const secondaryMacros = MACROS.slice(1);

  return (
    <>
      <Card>
        <CardContent className="space-y-4 p-4">
          <DateNav date={activeDate} />
          {plan.label && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <WeekPlanBadge plan={plan} />
              <span className="text-xs text-muted-foreground">{plan.caption}</span>
            </div>
          )}
          {dayLogs.length > 0 && (
            <div className="grid gap-5 border-t pt-4 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-6">
              <div className="flex justify-center">
                <MacroRing
                  value={totals.calories}
                  range={plan.goals.calories}
                  label="Eaten"
                  unit={calorieMacro.unit}
                  color={calorieMacro.color}
                  size={150}
                  stroke={12}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2 sm:gap-x-6">
                {secondaryMacros.map((m) => (
                  <MacroBar
                    key={m.key}
                    value={totals[m.key]}
                    range={plan.goals[m.key]}
                    label={m.label}
                    unit={m.unit}
                    color={m.color}
                  />
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {grouped.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-12 text-center">
          <p className="text-sm text-muted-foreground">No meals logged for this day.</p>
          {isEditor && (
            <Button asChild variant="outline" size="sm">
              <Link href={addHref}>
                <Plus className="size-4" />
                Log a meal
              </Link>
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {grouped.map((group) => {
            const meta = MEAL_TYPE_META[group.type];
            const Icon = meta.icon;
            return (
              <section key={group.type} className="space-y-3">
                <h2
                  className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide"
                  style={{ color: meta.color }}
                >
                  <Icon className="size-4" />
                  {group.type}
                </h2>
                <div className="space-y-3">
                  {group.items.map((log) => (
                    <MealCard
                      key={log.id}
                      log={log}
                      time={formatLocalTime(log.timestamp)}
                      isEditor={isEditor}
                      accent={meta.color}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

function MealCard({
  log,
  time,
  isEditor,
  accent,
}: {
  log: MealLog;
  time: string;
  isEditor: boolean;
  accent: string;
}) {
  return (
    <Card className="border-l-4" style={{ borderLeftColor: accent }}>
      <CardContent className="space-y-2.5 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="font-medium leading-snug">{log.description}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
              {time && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3.5" />
                  {time}
                </span>
              )}
              {log.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3.5" />
                  {log.location}
                </span>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-start gap-1">
            <div className="text-right leading-none">
              <span className="text-xl font-semibold tabular-nums text-[var(--calories)]">
                {formatNumber(log.calories)}
              </span>
              <span className="mt-0.5 block text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                kcal
              </span>
            </div>
            {isEditor && <DeleteButton id={log.id} />}
          </div>
        </div>
        <MacroInline log={log} />
      </CardContent>
    </Card>
  );
}

/** Matches DayLog's layout so the timezone-resolution swap doesn't shift the page. */
export function DayLogSkeleton() {
  return (
    <>
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="h-9 animate-pulse rounded-md bg-muted" />
          <div className="grid gap-5 border-t pt-4 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-6">
            <div className="flex justify-center">
              <div className="size-[150px] animate-pulse rounded-full bg-muted" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 sm:gap-x-6">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="space-y-2">
                  <div className="h-3 w-24 animate-pulse rounded bg-muted" />
                  <div className="h-2.5 w-full animate-pulse rounded-full bg-muted" />
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
      <div className="space-y-3">
        {[0, 1].map((i) => (
          <Card key={i} className="border-l-4 border-l-muted">
            <CardContent className="space-y-2.5 p-4">
              <div className="h-5 w-2/3 animate-pulse rounded bg-muted" />
              <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
              <div className="h-3 w-full animate-pulse rounded bg-muted" />
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
