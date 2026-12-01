"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ClientOnly } from "@/components/client-only";
import { axisTick, tooltipStyle } from "@/components/trends/chart-style";
import { formatNumber } from "@/lib/utils";
import type { MacroMeta } from "@/lib/macros";
import type { DailyTotals } from "@/lib/nutrition";
import type { GoalRange } from "@/lib/types";

/**
 * Time-series area chart for a single macro, with a goal reference line placed at
 * the ceiling (for `ceiling` macros) or the floor (for `floor` macros). Colors,
 * labels, units and the data key all come from the macro's `MACROS` metadata, so
 * every per-macro chart stays in sync with the single source of truth.
 */
export function MacroAreaChart({
  data,
  macro,
  range,
}: {
  data: DailyTotals[];
  macro: MacroMeta;
  range: GoalRange;
}) {
  const gradientId = `fill-${macro.key}`;
  const bound = macro.kind === "floor" ? range.min : range.max;
  const boundLabel = macro.kind === "floor" ? "Floor" : "Ceiling";

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{macro.label}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-48 w-full">
          <ClientOnly>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={macro.color} stopOpacity={0.4} />
                    <stop offset="100%" stopColor={macro.color} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} />
                <YAxis tickLine={false} axisLine={false} tick={axisTick} width={44} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v) => [`${formatNumber(Number(v))} ${macro.unit}`, macro.label]}
                />
                {bound > 0 && (
                  <ReferenceLine
                    y={bound}
                    stroke={macro.color}
                    strokeDasharray="5 5"
                    label={{
                      value: boundLabel,
                      position: "right",
                      fontSize: 10,
                      fill: "var(--muted-foreground)",
                    }}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey={macro.key}
                  stroke={macro.color}
                  strokeWidth={2}
                  fill={`url(#${gradientId})`}
                />
              </AreaChart>
            </ResponsiveContainer>
          </ClientOnly>
        </div>
      </CardContent>
    </Card>
  );
}
