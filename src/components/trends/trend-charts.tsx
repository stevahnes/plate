"use client";

import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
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
import { MACROS } from "@/lib/macros";
import { averageTotals, lastNDaysTotals } from "@/lib/nutrition";
import { formatGoalRange } from "@/lib/goals";
import { cn, formatNumber } from "@/lib/utils";
import type { Goals, MealLog } from "@/lib/types";
import { ClientOnly } from "@/components/client-only";

const RANGES = [7, 14, 30] as const;
type Range = (typeof RANGES)[number];

const tooltipStyle = {
  borderRadius: 10,
  border: "1px solid var(--border)",
  background: "var(--popover)",
  color: "var(--popover-foreground)",
  fontSize: 12,
} as const;

const axisTick = { fontSize: 11, fill: "var(--muted-foreground)" } as const;

/**
 * Takes raw logs rather than pre-bucketed days — the day each log belongs to and
 * the trailing-30-day window depend on the viewer's timezone, so both are derived
 * here on the client.
 */
export function TrendCharts({ logs, goals }: { logs: MealLog[]; goals: Goals }) {
  const [range, setRange] = useState<Range>(7);

  const data = useMemo(() => lastNDaysTotals(logs, Math.max(...RANGES)), [logs]);
  const sliced = useMemo(() => data.slice(-range), [data, range]);
  const averages = useMemo(() => averageTotals(sliced), [sliced]);
  const macroMeta = MACROS.find((m) => m.key === "calories")!;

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
                {goals.calories.min > 0 && goals.calories.max > 0 && (
                  <ReferenceArea
                    y1={goals.calories.min}
                    y2={goals.calories.max}
                    fill={macroMeta.color}
                    fillOpacity={0.08}
                    stroke="none"
                  />
                )}
                {goals.calories.min > 0 && (
                  <ReferenceLine
                    y={goals.calories.min}
                    stroke={macroMeta.color}
                    strokeDasharray="5 5"
                    strokeOpacity={0.6}
                    label={{ value: "Floor", position: "right", fontSize: 10, fill: "var(--muted-foreground)" }}
                  />
                )}
                {goals.calories.max > 0 && (
                  <ReferenceLine
                    y={goals.calories.max}
                    stroke={macroMeta.color}
                    strokeDasharray="5 5"
                    label={{ value: "Ceiling", position: "right", fontSize: 10, fill: "var(--muted-foreground)" }}
                  />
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
                <Bar dataKey="protein_g" name="Protein" stackId="m" fill="var(--protein)" radius={[0, 0, 0, 0]} />
                <Bar dataKey="carbs_g" name="Carbs" stackId="m" fill="var(--carbs)" />
                <Bar dataKey="fats_g" name="Fats" stackId="m" fill="var(--fats)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            </ClientOnly>
          </div>
        </CardContent>
      </Card>

      {/* Cholesterol area */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Cholesterol</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-48 w-full">
            <ClientOnly>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={sliced} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="cholFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--cholesterol)" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="var(--cholesterol)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} />
                <YAxis tickLine={false} axisLine={false} tick={axisTick} width={44} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v) => [`${formatNumber(Number(v))} mg`, "Cholesterol"]}
                />
                {goals.cholesterol_mg.max > 0 && (
                  <ReferenceLine
                    y={goals.cholesterol_mg.max}
                    stroke="var(--cholesterol)"
                    strokeDasharray="5 5"
                    label={{ value: "Ceiling", position: "right", fontSize: 10, fill: "var(--muted-foreground)" }}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="cholesterol_mg"
                  stroke="var(--cholesterol)"
                  strokeWidth={2}
                  fill="url(#cholFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
            </ClientOnly>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
