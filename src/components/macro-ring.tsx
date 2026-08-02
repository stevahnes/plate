import { formatNumber } from "@/lib/utils";
import { evaluateGoal, formatGoalRange, goalCaption } from "@/lib/goals";
import type { GoalRange } from "@/lib/types";

/** Tailwind text color for a goal status. */
function captionClass(kind: "none" | "under" | "good" | "over"): string {
  if (kind === "over") return "text-destructive";
  if (kind === "good") return "text-primary";
  return "text-muted-foreground";
}

interface MacroRingProps {
  value: number;
  range: GoalRange;
  label: string;
  unit: string;
  color: string;
  size?: number;
  stroke?: number;
}

/** A single circular progress ring rendered as inline SVG (server-safe). */
export function MacroRing({
  value,
  range,
  label,
  unit,
  color,
  size = 120,
  stroke = 10,
}: MacroRingProps) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const e = evaluateGoal(value, range);
  const dash = circumference * e.pct;
  const fill = e.kind === "over" ? "var(--destructive)" : color;
  const cx = size / 2;
  const cy = size / 2;

  // Floor tick: position along the ring (shares the SVG's -90° rotation).
  let tick: { x1: number; y1: number; x2: number; y2: number } | null = null;
  if (e.floorMarkerPct != null) {
    const theta = e.floorMarkerPct * 2 * Math.PI;
    const inner = radius - stroke / 2 - 1;
    const outer = radius + stroke / 2 + 1;
    tick = {
      x1: cx + inner * Math.cos(theta),
      y1: cy + inner * Math.sin(theta),
      x2: cx + outer * Math.cos(theta),
      y2: cy + outer * Math.sin(theta),
    };
  }

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="var(--muted)"
            strokeWidth={stroke}
          />
          {e.denom > 0 && (
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke={fill}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={`${dash} ${circumference}`}
            />
          )}
          {tick && (
            <line
              x1={tick.x1}
              y1={tick.y1}
              x2={tick.x2}
              y2={tick.y2}
              stroke="var(--foreground)"
              strokeWidth={2}
              strokeLinecap="round"
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-lg font-semibold tabular-nums">
            {formatNumber(value)}
          </span>
          <span className="text-[10px] text-muted-foreground">
            {formatGoalRange(range, unit)}
          </span>
        </div>
      </div>
      <div className="text-center">
        <p className="text-sm font-medium">{label}</p>
        <p className={`text-xs ${captionClass(e.kind)}`}>
          {goalCaption(value, range, unit)}
        </p>
      </div>
    </div>
  );
}

interface MacroBarProps {
  value: number;
  range: GoalRange;
  label: string;
  unit: string;
  color: string;
}

/** Horizontal progress bar variant for secondary macros. */
export function MacroBar({ value, range, label, unit, color }: MacroBarProps) {
  const e = evaluateGoal(value, range);
  const pct = Math.min(100, Math.max(0, e.pct * 100));
  const fill = e.kind === "over" ? "var(--destructive)" : color;

  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex min-w-0 items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <span className="shrink-0 tabular-nums text-muted-foreground">
          {formatNumber(value)}
          <span className="text-muted-foreground/70">
            {" "}
            / {formatGoalRange(range, unit)}
          </span>
        </span>
      </div>
      <div className="relative h-2.5 w-full min-w-0 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${pct}%`, backgroundColor: fill }}
        />
        {e.floorMarkerPct != null && (
          <span
            className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 rounded-full bg-foreground/70"
            style={{ left: `${Math.min(100, e.floorMarkerPct * 100)}%` }}
            aria-hidden
          />
        )}
      </div>
      <p className={`text-xs ${captionClass(e.kind)}`}>
        {goalCaption(value, range, unit)}
      </p>
    </div>
  );
}
