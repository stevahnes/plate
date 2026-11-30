"use client";

import { Flame } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MacroRing, MacroBar } from "@/components/macro-ring";
import { logsOnLocalDay, sumTotals } from "@/lib/nutrition";
import { MACROS } from "@/lib/macros";
import { toDateKey } from "@/lib/utils";
import type { Goals, MealLog } from "@/lib/types";

/**
 * Today's calorie ring and macro bars. Client-side so "today" starts at local
 * midnight — a meal logged just after midnight counts toward the right day.
 */
export function TodaySummary({
  logs,
  goals,
}: {
  logs: MealLog[];
  goals: Goals;
}) {
  const totals = sumTotals(logsOnLocalDay(logs, toDateKey()));
  const calorieMacro = MACROS[0];
  const secondaryMacros = MACROS.slice(1);

  return (
    <>
      <Card className="lg:col-span-1">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Flame className="size-4 text-[var(--calories)]" />
            Calories
          </CardTitle>
        </CardHeader>
        <CardContent className="flex justify-center pt-2">
          <MacroRing
            value={totals.calories}
            range={goals.calories}
            label="Eaten today"
            unit={calorieMacro.unit}
            color={calorieMacro.color}
            size={180}
            stroke={14}
          />
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Macronutrients</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 pt-2 sm:grid-cols-2">
          {secondaryMacros.map((m) => (
            <MacroBar
              key={m.key}
              value={totals[m.key]}
              range={goals[m.key]}
              label={m.label}
              unit={m.unit}
              color={m.color}
            />
          ))}
        </CardContent>
      </Card>
    </>
  );
}

/** Placeholder matching TodaySummary's two-card grid footprint. */
export function TodaySummarySkeleton() {
  return (
    <>
      <Card className="lg:col-span-1">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Flame className="size-4 text-[var(--calories)]" />
            Calories
          </CardTitle>
        </CardHeader>
        <CardContent className="flex justify-center pt-2">
          <div className="size-[180px] animate-pulse rounded-full bg-muted" />
        </CardContent>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Macronutrients</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 pt-2 sm:grid-cols-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="space-y-2">
              <div className="h-3 w-24 animate-pulse rounded bg-muted" />
              <div className="h-2 w-full animate-pulse rounded-full bg-muted" />
            </div>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
