"use client";

import { useMemo, useState, useTransition } from "react";
import { CalendarRange, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveWeekSplit } from "@/app/actions/week-plan";
import { MACROS } from "@/lib/macros";
import { formatGoalRange } from "@/lib/goals";
import {
  SPLIT_MACROS,
  WEEK_SPLIT_LIMITS,
  normalizeWeekSplit,
  splitGoals,
} from "@/lib/week-plan";
import { formatNumber } from "@/lib/utils";
import type { Goals, WeekSplitPolicy } from "@/lib/types";

type NumericField = keyof typeof WEEK_SPLIT_LIMITS;

const FIELDS: {
  key: NumericField;
  label: string;
  suffix: string;
  hint: string;
}[] = [
  {
    key: "weekendBoostPct",
    label: "Weekend boost",
    suffix: "%",
    hint: "How much more a weekend day gets than a weekday. Weekdays tighten to match, so the week's total never moves.",
  },
  {
    key: "calorieThresholdPct",
    label: "Friday calorie threshold",
    suffix: "%",
    hint: "Share of the Mon–Thu calorie budget you must be at or under to earn a relaxed Friday. 100% = at or under budget.",
  },
  {
    key: "proteinThresholdPct",
    label: "Friday protein threshold",
    suffix: "%",
    hint: "Share of the Mon–Thu protein floor you must have hit. 95% allows a small shortfall.",
  },
  {
    key: "minLoggedDays",
    label: "Days logged required",
    suffix: "of 4",
    hint: "How many of Mon–Thu need meals logged before Friday can relax. Stops an untracked week from reading as 'on budget'.",
  },
];

/**
 * Editor for the weekday/weekend split, with a live preview of the targets it
 * derives. Base goals are treated as the weekly average, so the preview also
 * shows the week total — which stays put no matter how the boost is set.
 */
export function WeekSplitForm({
  initial,
  base,
  disabled,
  readOnly = false,
}: {
  initial: WeekSplitPolicy;
  base: Goals;
  disabled: boolean;
  readOnly?: boolean;
}) {
  const [policy, setPolicy] = useState<WeekSplitPolicy>(() => normalizeWeekSplit(initial));
  const [fields, setFields] = useState<Record<NumericField, string>>(() => ({
    weekendBoostPct: String(initial.weekendBoostPct),
    calorieThresholdPct: String(initial.calorieThresholdPct),
    proteinThresholdPct: String(initial.proteinThresholdPct),
    minLoggedDays: String(initial.minLoggedDays),
  }));
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setField(key: NumericField, raw: string) {
    setFields((prev) => ({ ...prev, [key]: raw }));
    setPolicy((prev) => ({ ...prev, [key]: Number(raw) || 0 }));
    setSaved(false);
  }

  function setEnabled(enabled: boolean) {
    setPolicy((prev) => ({ ...prev, enabled }));
    setSaved(false);
  }

  // Previewed against a forced-on policy, so turning the split off still shows
  // what it would do rather than collapsing every row to the base numbers.
  const preview = useMemo(
    () => splitGoals(base, normalizeWeekSplit({ ...policy, enabled: true })),
    [base, policy],
  );

  // Read whichever calorie bound is actually set, so a floor-only goal still
  // previews a meaningful week total rather than 0.
  const weekTotal = useMemo(() => {
    const side = base.calories.max > 0 ? "max" : "min";
    const bound = base.calories[side];
    return {
      bound,
      base: bound * 7,
      split: preview.weekday.calories[side] * 5 + preview.weekend.calories[side] * 2,
    };
  }, [base, preview]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        const res = await saveWeekSplit(policy);
        if (res.ok && res.policy) {
          // Re-sync to the clamped values the server actually stored.
          setPolicy(res.policy);
          setFields({
            weekendBoostPct: String(res.policy.weekendBoostPct),
            calorieThresholdPct: String(res.policy.calorieThresholdPct),
            proteinThresholdPct: String(res.policy.proteinThresholdPct),
            minLoggedDays: String(res.policy.minLoggedDays),
          });
          setSaved(true);
        } else {
          setError(res.error ?? "Failed to save the week plan.");
        }
      } catch (err) {
        console.error("saveWeekSplit failed", err);
        setError(err instanceof Error ? err.message : "Failed to save the week plan.");
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <label className="flex items-start gap-3 rounded-xl border p-4">
        <input
          type="checkbox"
          className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]"
          checked={policy.enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          disabled={readOnly}
          aria-label="Split weekdays and weekends"
        />
        <span className="space-y-1">
          <span className="block text-sm font-medium">Split weekdays and weekends</span>
          <span className="block text-xs text-muted-foreground">
            Mon–Thu run stricter and Sat–Sun relax. Friday is decided by how Mon–Thu went. Off
            means every day uses your base goals exactly as before.
          </span>
        </span>
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((f) => (
          <div key={f.key} className="space-y-1">
            <Label htmlFor={f.key} className="text-xs font-medium">
              {f.label}
              <span className="ml-1 font-normal text-muted-foreground">({f.suffix})</span>
            </Label>
            <Input
              id={f.key}
              type="number"
              inputMode="numeric"
              min={WEEK_SPLIT_LIMITS[f.key].min}
              max={WEEK_SPLIT_LIMITS[f.key].max}
              value={fields[f.key]}
              onChange={(e) => setField(f.key, e.target.value)}
              readOnly={readOnly}
              className={readOnly ? "cursor-default opacity-75" : ""}
            />
            <p className="text-xs text-muted-foreground">{f.hint}</p>
          </div>
        ))}
      </div>

      <div className="space-y-2 rounded-xl border p-4">
        <p className="flex items-center gap-2 text-sm font-medium">
          <CalendarRange className="size-4 text-primary" />
          Derived targets
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-1 pr-3 font-medium">Macro</th>
                <th className="py-1 pr-3 font-medium">Mon–Thu</th>
                <th className="py-1 pr-3 font-medium">Sat–Sun</th>
              </tr>
            </thead>
            <tbody>
              {MACROS.map((m) => {
                const split = SPLIT_MACROS.includes(m.key);
                return (
                  <tr key={m.key} className="border-t">
                    <td className="py-1.5 pr-3">
                      <span className="flex items-center gap-1.5">
                        <span
                          className="size-2 rounded-full"
                          style={{ backgroundColor: m.color }}
                        />
                        {m.label}
                      </span>
                    </td>
                    <td className="py-1.5 pr-3 tabular-nums">
                      {formatGoalRange(preview.weekday[m.key], m.unit)}
                    </td>
                    <td className="py-1.5 pr-3 tabular-nums">
                      {split ? (
                        formatGoalRange(preview.weekend[m.key], m.unit)
                      ) : (
                        <span className="text-muted-foreground">
                          {formatGoalRange(preview.weekend[m.key], m.unit)} · held
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          Protein and fibre floors are held every day — a relaxed day costs calories, not protein.
        </p>
        {weekTotal.base > 0 && (
          <p className="text-xs font-medium tabular-nums">
            Week total: {formatNumber(weekTotal.split)} kcal
            <span className="font-normal text-muted-foreground">
              {" "}
              · base 7 × {formatNumber(weekTotal.bound)} = {formatNumber(weekTotal.base)} kcal
            </span>
          </p>
        )}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {readOnly ? (
        <p className="text-sm text-muted-foreground">
          You have view-only access. Unlock with the edit passcode to change the week plan.
        </p>
      ) : (
        <>
          {disabled && (
            <p className="text-sm text-amber-600 dark:text-amber-400">
              Connect Google Sheets to persist the week plan. Changes won&apos;t be saved until then.
            </p>
          )}
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={pending || disabled} size="lg">
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              Save week plan
            </Button>
            {saved && !pending && <span className="text-sm font-medium text-primary">Saved!</span>}
          </div>
        </>
      )}
    </form>
  );
}
