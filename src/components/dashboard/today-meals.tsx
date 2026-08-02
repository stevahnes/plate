"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { logsOnLocalDay } from "@/lib/nutrition";
import { toDateKey } from "@/lib/utils";
import type { MealLog } from "@/lib/types";

/**
 * Today's logged meals. Client-side so the day boundary is the device's local
 * midnight — see TodaySummary.
 */
export function TodayMeals({
  logs,
  isEditor,
}: {
  logs: MealLog[];
  isEditor: boolean;
}) {
  const todayLogs = logsOnLocalDay(logs, toDateKey());

  return (
    <TodayMealsCard count={todayLogs.length}>
      {todayLogs.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <p className="text-sm text-muted-foreground">
            Nothing logged yet today. Snap your first meal to get started.
          </p>
          {isEditor && (
            <Button asChild variant="outline" size="sm">
              <Link href="/add?from=%2F">
                <Plus className="size-4" />
                Log a meal
              </Link>
            </Button>
          )}
        </div>
      ) : (
        <ul className="min-w-0 divide-y">
          {todayLogs
            .slice()
            .sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1))
            .map((l) => (
              <li
                key={l.id}
                className="flex min-w-0 items-center justify-between gap-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {l.description}
                  </p>
                  <p className="text-xs text-muted-foreground">{l.meal_type}</p>
                </div>
                <span className="shrink-0 text-sm font-medium tabular-nums text-[var(--calories)]">
                  {l.calories} kcal
                </span>
              </li>
            ))}
        </ul>
      )}
    </TodayMealsCard>
  );
}

/** Placeholder matching TodayMeals' card footprint. */
export function TodayMealsSkeleton() {
  return (
    <TodayMealsCard>
      <div className="divide-y">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-3 py-2.5"
          >
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
              <div className="h-3 w-16 animate-pulse rounded bg-muted" />
            </div>
            <div className="h-4 w-16 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
    </TodayMealsCard>
  );
}

function TodayMealsCard({
  count,
  children,
}: {
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-base">
          Today&apos;s meals
          {count !== undefined && (
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              {count} logged
            </span>
          )}
        </CardTitle>
        <Link
          href="/log"
          className="text-xs font-medium text-primary hover:underline"
        >
          Open daily log
        </Link>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
