import { Flame } from "lucide-react";
import { MACROS } from "@/lib/macros";
import { formatNumber } from "@/lib/utils";
import type { MacroKey } from "@/lib/types";

/** Compact macro/calorie pill badges — used on log cards and saved-food rows. */
export function MacroPills({ log }: { log: Record<MacroKey, number> }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <span
        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
        style={{ backgroundColor: "color-mix(in oklch, var(--calories) 16%, transparent)", color: "var(--calories)" }}
      >
        <Flame className="size-3" />
        {formatNumber(log.calories)} kcal
      </span>
      {MACROS.filter((m) => m.key !== "calories").map((m) => (
        <span
          key={m.key}
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
          style={{
            backgroundColor: `color-mix(in oklch, ${m.color} 14%, transparent)`,
            color: m.color,
          }}
        >
          {m.short} {formatNumber(log[m.key])}{m.unit}
        </span>
      ))}
    </div>
  );
}
