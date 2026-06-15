import { clamp, formatNumber } from "@/lib/utils";

interface MacroRingProps {
  value: number;
  goal: number;
  label: string;
  unit: string;
  color: string;
  size?: number;
  stroke?: number;
}

/** A single circular progress ring rendered as inline SVG (server-safe). */
export function MacroRing({
  value,
  goal,
  label,
  unit,
  color,
  size = 120,
  stroke = 10,
}: MacroRingProps) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = goal > 0 ? clamp(value / goal, 0, 1) : 0;
  const dash = circumference * pct;
  const remaining = Math.round(goal - value);
  const over = remaining < 0;

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--muted)"
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circumference}`}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-lg font-semibold tabular-nums">{formatNumber(value)}</span>
          <span className="text-[10px] text-muted-foreground">/ {formatNumber(goal)} {unit}</span>
        </div>
      </div>
      <div className="text-center">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">
          {over ? (
            <span className="text-destructive">{formatNumber(Math.abs(remaining))} {unit} over</span>
          ) : (
            <>{formatNumber(remaining)} {unit} left</>
          )}
        </p>
      </div>
    </div>
  );
}

interface MacroBarProps {
  value: number;
  goal: number;
  label: string;
  unit: string;
  color: string;
}

/** Horizontal progress bar variant for secondary macros. */
export function MacroBar({ value, goal, label, unit, color }: MacroBarProps) {
  const pct = goal > 0 ? clamp(value / goal, 0, 1) * 100 : 0;
  const remaining = Math.round(goal - value);
  const over = remaining < 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {formatNumber(value)}
          <span className="text-muted-foreground/70"> / {formatNumber(goal)} {unit}</span>
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {over ? (
          <span className="text-destructive">{formatNumber(Math.abs(remaining))} {unit} over</span>
        ) : (
          <>{formatNumber(remaining)} {unit} remaining</>
        )}
      </p>
    </div>
  );
}
