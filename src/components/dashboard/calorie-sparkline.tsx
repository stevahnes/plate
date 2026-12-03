"use client";

import {
  Area,
  AreaChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from "recharts";
import { useMemo } from "react";
import { lastNDaysTotals } from "@/lib/nutrition";
import { formatNumber } from "@/lib/utils";
import type { GoalRange, MealLog } from "@/lib/types";
import { ClientOnly } from "@/components/client-only";

/**
 * Takes raw logs rather than pre-bucketed days: the last-N-day window and each
 * log's day depend on the viewer's timezone, so they're derived here on the
 * client instead of on the server.
 */
export function CalorieSparkline({
  logs,
  days,
  range,
}: {
  logs: MealLog[];
  days: number;
  range: GoalRange;
}) {
  const data = useMemo(() => lastNDaysTotals(logs, days), [logs, days]);
  const hasMin = range.min > 0;
  const hasMax = range.max > 0;
  return (
    <div className="h-32 w-full">
      <ClientOnly>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
          <defs>
            <linearGradient id="calFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--calories)" stopOpacity={0.4} />
              <stop offset="100%" stopColor="var(--calories)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
          />
          {hasMin && hasMax && (
            <ReferenceArea
              y1={range.min}
              y2={range.max}
              fill="var(--muted-foreground)"
              fillOpacity={0.1}
              stroke="none"
            />
          )}
          {hasMin && (
            <ReferenceLine y={range.min} stroke="var(--muted-foreground)" strokeDasharray="4 4" strokeOpacity={0.5} />
          )}
          {hasMax && (
            <ReferenceLine y={range.max} stroke="var(--muted-foreground)" strokeDasharray="4 4" strokeOpacity={0.6} />
          )}
          <Tooltip
            cursor={{ stroke: "var(--border)" }}
            contentStyle={{
              borderRadius: 10,
              border: "1px solid var(--border)",
              background: "var(--popover)",
              color: "var(--popover-foreground)",
              fontSize: 12,
            }}
            formatter={(value) => [`${formatNumber(Number(value))} kcal`, "Calories"]}
          />
          <Area
            type="monotone"
            dataKey="calories"
            stroke="var(--calories)"
            strokeWidth={2}
            fill="url(#calFill)"
            dot={{ r: 2, fill: "var(--calories)" }}
          />
        </AreaChart>
      </ResponsiveContainer>
      </ClientOnly>
    </div>
  );
}
