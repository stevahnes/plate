import { CalendarRange } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { EffectiveDayGoals } from "@/lib/week-plan";

/**
 * Which half of the week a day belongs to, and — on a Friday — which way it fell.
 * Renders nothing when the split is off (the plan carries an empty label), so
 * every surface is unchanged for anyone who hasn't opted in.
 */
export function WeekPlanBadge({
  plan,
  className,
}: {
  plan: EffectiveDayGoals;
  className?: string;
}) {
  if (!plan.label) return null;
  const relaxed = plan.category === "weekend" || plan.fridayMode === "relaxed";
  return (
    <Badge variant={relaxed ? "default" : "muted"} className={className ?? "shrink-0"}>
      <CalendarRange className="size-3" />
      {plan.label}
    </Badge>
  );
}
