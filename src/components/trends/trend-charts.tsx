"use client";

import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Flame } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MACROS, MACRO_BY_KEY } from "@/lib/macros";
import { averageTotals, lastNDaysTotals } from "@/lib/nutrition";
import { formatGoalRange } from "@/lib/goals";
import { splitGoals } from "@/lib/week-plan";
import { cn, formatNumber } from "@/lib/utils";
import type { Goals, MacroKey, MealLog, WeekSplitPolicy } from "@/lib/types";
import { ClientOnly } from "@/components/client-only";
import { MacroAreaChart } from "@/components/trends/macro-area-chart";
import { axisTick, tooltipStyle } from "@/components/trends/chart-style";

const RANGES = [7, 14, 30] as const;
type Range = (typeof RANGES)[number];

/** Macros stacked in the distribution chart (fibre is a component of carbs). */
const DISTRIBUTION_KEYS: MacroKey[] = ["protein_g", "carbs_g", "fats_g"];

/**
 * Takes raw logs rather than pre-bucketed days — the day each log belongs to and
 * the trailing-30-day window depend on the viewer's timezone, so both are derived
 * here on the client.
 */
export function TrendCharts({
  logs,
  goals,
  weekSplit,
}: {
  logs: MealLog[];
  goals: Goals;
  weekSplit: WeekSplitPolicy;
}) {
  const [range, setRange] = useState<Range>(7);

  const data = useMemo(() => lastNDaysTotals(logs, Math.max(...RANGES)), [logs]);
  const sliced = useMemo(() => data.slice(-range), [data, range]);
  const averages = useMemo(() => averageTotals(sliced), [sliced]);
  const macroMeta = MACROS.find((m) => m.key === "calories")!;

  // With the split on, a single band would contradict the day views: the series
  // crosses two different targets. Both bands are drawn instead, so a weekend
  // spike reads against the allowance that actually applied to it. With it off
  // the two collapse to the same values and this renders exactly as before.
  const split = useMemo(() => splitGoals(goals, weekSplit), [goals, weekSplit]);
  const bands = weekSplit.enabled
    ? [
        { key: "weekend", range: split.weekend.calories, label: "Sat–Sun" },
        { key: "weekday", range: split.weekday.calories, label: "Mon–Thu" },
      ]
    : [{ key: "base", range: goals.calories, label: "" }];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1 rounded-lg border bg-card p-1">
        {RANGES.map((r) => (
          <button
            key={r}
            onClick={() => setRange(r)}
            className={cn(
              "flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              range === r
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {r} days
          </button>
        ))}
      </div>

      {/* Average metric cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {MACROS.map((m) => (
          <Card key={m.key}>
            <CardContent className="p-4">
              <div className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full" style={{ backgroundColor: m.color }} />
                <p className="text-xs text-muted-foreground">Avg {m.label}</p>
              </div>
              <p className="mt-1 text-xl font-semibold tabular-nums">
                {formatNumber(averages[m.key])}
                <span className="ml-1 text-xs font-normal text-muted-foreground">{m.unit}</span>
              </p>
              <p className="text-xs text-muted-foreground">
                goal {formatGoalRange(goals[m.key])}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Calorie trend line chart */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Flame className="size-4 text-[var(--calories)]" />
            Calorie trend
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-64 w-full">
            <ClientOnly>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sliced} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} />
                <YAxis tickLine={false} axisLine={false} tick={axisTick} width={44} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v) => [`${formatNumber(Number(v))} kcal`, "Calories"]}
                />
                {bands.map((b) =>
                  b.range.min > 0 && b.range.max > 0 ? (
                    <ReferenceArea
                      key={`area-${b.key}`}
                      y1={b.range.min}
                      y2={b.range.max}
                      fill={macroMeta.color}
                      fillOpacity={0.08}
                      stroke="none"
                    />
                  ) : null,
                )}
                {bands.map((b) =>
                  b.range.min > 0 ? (
                    <ReferenceLine
                      key={`floor-${b.key}`}
                      y={b.range.min}
                      stroke={macroMeta.color}
                      strokeDasharray="5 5"
                      strokeOpacity={0.6}
                      label={{
                        value: b.label ? `${b.label} floor` : "Floor",
                        position: "right",
                        fontSize: 10,
                        fill: "var(--muted-foreground)",
                      }}
                    />
                  ) : null,
                )}
                {bands.map((b) =>
                  b.range.max > 0 ? (
                    <ReferenceLine
                      key={`ceiling-${b.key}`}
                      y={b.range.max}
                      stroke={macroMeta.color}
                      strokeDasharray="5 5"
                      label={{
                        value: b.label ? `${b.label} ceiling` : "Ceiling",
                        position: "right",
                        fontSize: 10,
                        fill: "var(--muted-foreground)",
                      }}
                    />
                  ) : null,
                )}
                <Line
                  type="monotone"
                  dataKey="calories"
                  stroke="var(--calories)"
                  strokeWidth={2.5}
                  dot={{ r: 2 }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
            </ClientOnly>
          </div>
        </CardContent>
      </Card>

      {/* Macro distribution stacked bar */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Macro distribution</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-64 w-full">
            <ClientOnly>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sliced} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} />
                <YAxis tickLine={false} axisLine={false} tick={axisTick} width={44} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v, name) => [`${formatNumber(Number(v))} g`, name]}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {DISTRIBUTION_KEYS.map((key, i) => {
                  const m = MACRO_BY_KEY[key];
                  return (
                    <Bar
                      key={key}
                      dataKey={key}
                      name={m.label}
                      stackId="m"
                      fill={m.color}
                      radius={i === DISTRIBUTION_KEYS.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                    />
                  );
                })}
              </BarChart>
            </ResponsiveContainer>
            </ClientOnly>
          </div>
        </CardContent>
      </Card>

      {/* Cholesterol + fibre — one reusable macro area chart each */}
      <MacroAreaChart
        data={sliced}
        macro={MACRO_BY_KEY.cholesterol_mg}
        range={split.weekday.cholesterol_mg}
        relaxedRange={weekSplit.enabled ? split.weekend.cholesterol_mg : undefined}
      />
      {/* Fibre is a floor, so it is held every day — one line, no relaxed band. */}
      <MacroAreaChart data={sliced} macro={MACRO_BY_KEY.fibre_g} range={split.weekday.fibre_g} />
    </div>
  );
}
