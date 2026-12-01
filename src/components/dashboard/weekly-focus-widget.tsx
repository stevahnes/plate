"use client";

import Link from "next/link";
import { ArrowRight, CalendarRange, Target } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useIsClient } from "@/components/client-only";
import {
  currentWeekStart,
  dayKey,
  evaluateFocusMetric,
  logsInWeek,
  weekDayKeys,
  type FocusProgress,
} from "@/lib/weekly";
import { cn } from "@/lib/utils";
import type { ExtrasRules, MealLog, WeeklyFocusMetric, WeeklyReview } from "@/lib/types";

/** How many individual extras to list before collapsing into "+N more". */
const MAX_CONTRIBUTORS = 5;

const STATUS_BAR: Record<FocusProgress["status"], string> = {
  good: "bg-primary",
  warn: "bg-amber-500",
  bad: "bg-destructive",
  neutral: "bg-muted-foreground",
};

const STATUS_TEXT: Record<FocusProgress["status"], string> = {
  good: "text-primary",
  warn: "text-amber-600 dark:text-amber-400",
  bad: "text-destructive",
  neutral: "text-muted-foreground",
};

interface Derived {
  progress: FocusProgress | null;
  daysLeft: number;
}

/** Live focus progress for the in-progress week (client-only — timezone math). */
function computeDerived(
  metric: WeeklyFocusMetric,
  logs: MealLog[],
  rules: ExtrasRules,
): Derived {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const cw = currentWeekStart(new Date(), tz);
  const keys = weekDayKeys(cw);
  const idx = keys.indexOf(dayKey(new Date(), tz));
  const daysLeft = idx >= 0 ? 7 - idx : 0;
  const progress = evaluateFocusMetric(metric, logsInWeek(logs, cw, tz), tz, rules);
  return { progress, daysLeft };
}

/**
 * Dashboard card for the current week's focus with a live counter against this
 * week's logs. The tracked metric comes from the live plan (`activeFocus`,
 * falling back to the latest review); the extras definition comes from
 * `extrasRules`. Timezone-dependent, so derived during render after mount.
 */
export function WeeklyFocusWidget({
  review,
  logs,
  activeFocus,
  extrasRules,
}: {
  review: WeeklyReview | null;
  logs: MealLog[];
  activeFocus: WeeklyFocusMetric | null;
  extrasRules: ExtrasRules;
}) {
  const isClient = useIsClient();
  const metric = activeFocus ?? review?.focus_metric ?? null;
  const derived =
    isClient && review && metric ? computeDerived(metric, logs, extrasRules) : null;

  // No review yet → invite the user to open the Weekly tab.
  if (!review) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarRange className="size-4 text-primary" />
            Weekly focus
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            No weekly review yet. Open the Weekly tab to get your first recap and a focus to track.
          </p>
          <Link
            href="/weekly"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            Open Weekly <ArrowRight className="size-4" />
          </Link>
        </CardContent>
      </Card>
    );
  }

  const progress = derived?.progress ?? null;
  const daysLeft = derived?.daysLeft ?? 0;
  const pct = progress ? Math.min(100, Math.max(0, progress.ratio * 100)) : 0;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Target className="size-4 text-primary" />
          Weekly focus
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Link href="/weekly" className="block">
          <p className="font-medium leading-snug hover:underline">{review.focus_headline}</p>
        </Link>

        {progress ? (
          <div className="space-y-2.5">
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="text-muted-foreground">{progress.label}</span>
                <span className={cn("font-semibold tabular-nums", STATUS_TEXT[progress.status])}>
                  {progress.caption}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={cn("h-full rounded-full transition-all", STATUS_BAR[progress.status])}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>

            {/* What moved the counter — the specific extras logged this week. */}
            {progress.type === "extras_count" &&
              (progress.contributors.length > 0 ? (
                <ul className="space-y-1 border-t pt-2">
                  {progress.contributors.slice(0, MAX_CONTRIBUTORS).map((c, i) => (
                    <li key={i} className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="flex min-w-0 items-baseline gap-1.5">
                        <span
                          className={cn(
                            "size-1.5 shrink-0 translate-y-[-1px] rounded-full",
                            STATUS_BAR[progress.status],
                          )}
                        />
                        <span className="truncate">{c.label}</span>
                      </span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {c.detail}
                      </span>
                    </li>
                  ))}
                  {progress.contributors.length > MAX_CONTRIBUTORS && (
                    <li className="pl-3 text-xs text-muted-foreground">
                      +{progress.contributors.length - MAX_CONTRIBUTORS} more
                    </li>
                  )}
                </ul>
              ) : (
                <p className="border-t pt-2 text-xs text-muted-foreground">
                  No extras logged yet this week — nice.
                </p>
              ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{review.focus_detail}</p>
        )}

        <p className="text-xs text-muted-foreground">
          {daysLeft > 0
            ? `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left this week`
            : "Week wrapping up"}
        </p>
      </CardContent>
    </Card>
  );
}
