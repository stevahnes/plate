"use client";

import { useMemo, useState, useTransition } from "react";
import { ArrowDownToLine, ArrowUpToLine, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveGoals, type GoalsInput } from "@/app/actions/goals";
import { MACROS, type GoalKind } from "@/lib/macros";
import { formatGoalRange } from "@/lib/goals";
import type { Goals, MacroKey } from "@/lib/types";

type RangeFields = { min: string; max: string };
type FormState = Record<MacroKey, RangeFields>;

const KIND_HINT: Record<GoalKind, string> = {
  floor: "Aim to reach at least the floor.",
  ceiling: "Try to stay under the ceiling.",
  band: "Keep within the range.",
};

function toField(n: number): string {
  return n > 0 ? String(n) : "";
}

export function GoalsForm({
  initial,
  disabled,
  readOnly = false,
}: {
  initial: Goals;
  disabled: boolean;
  readOnly?: boolean;
}) {
  const [values, setValues] = useState<FormState>(() =>
    Object.fromEntries(
      MACROS.map((m) => [
        m.key,
        { min: toField(initial[m.key].min), max: toField(initial[m.key].max) },
      ]),
    ) as FormState,
  );
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function update(key: MacroKey, side: keyof RangeFields, v: string) {
    setValues((prev) => ({ ...prev, [key]: { ...prev[key], [side]: v } }));
    setSaved(false);
  }

  // Per-macro client-side validation: floor must not exceed ceiling.
  const fieldErrors = useMemo(() => {
    const errs: Partial<Record<MacroKey, string>> = {};
    for (const m of MACROS) {
      const min = Number(values[m.key].min) || 0;
      const max = Number(values[m.key].max) || 0;
      if (min > 0 && max > 0 && min > max) {
        errs[m.key] = "Floor is above the ceiling.";
      }
    }
    return errs;
  }, [values]);

  const hasErrors = Object.keys(fieldErrors).length > 0;

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (hasErrors) {
      setError("Fix the highlighted ranges before saving.");
      return;
    }
    const payload = Object.fromEntries(
      MACROS.map((m) => [
        m.key,
        { min: Number(values[m.key].min) || 0, max: Number(values[m.key].max) || 0 },
      ]),
    ) as GoalsInput;

    startTransition(async () => {
      try {
        const res = await saveGoals(payload);
        if (res.ok) {
          setSaved(true);
        } else {
          setError(res.error ?? "Failed to save goals.");
        }
      } catch (err) {
        console.error("saveGoals failed", err);
        setError(err instanceof Error ? err.message : "Failed to save goals.");
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="divide-y rounded-xl border">
        {MACROS.map((m) => {
          const fieldError = fieldErrors[m.key];
          const preview = formatGoalRange(
            { min: Number(values[m.key].min) || 0, max: Number(values[m.key].max) || 0 },
            m.unit,
          );
          return (
            <div key={m.key} className="space-y-3 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ backgroundColor: m.color }} />
                  <span className="font-medium">{m.label}</span>
                  <span className="text-xs text-muted-foreground">({m.unit})</span>
                </div>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                  {preview}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <RangeInput
                  id={`${m.key}_min`}
                  icon={<ArrowDownToLine className="size-3.5" />}
                  caption="Floor — at least"
                  value={values[m.key].min}
                  onChange={(v) => update(m.key, "min", v)}
                  readOnly={readOnly}
                  invalid={Boolean(fieldError)}
                  emphasized={m.kind === "floor"}
                />
                <RangeInput
                  id={`${m.key}_max`}
                  icon={<ArrowUpToLine className="size-3.5" />}
                  caption="Ceiling — at most"
                  value={values[m.key].max}
                  onChange={(v) => update(m.key, "max", v)}
                  readOnly={readOnly}
                  invalid={Boolean(fieldError)}
                  emphasized={m.kind === "ceiling"}
                />
              </div>

              <p className={fieldError ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                {fieldError ?? KIND_HINT[m.kind]}
              </p>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        Leave a field blank for no limit on that side.
      </p>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {readOnly ? (
        <p className="text-sm text-muted-foreground">
          You have view-only access. Unlock with the edit passcode to change goals.
        </p>
      ) : (
        <>
          {disabled && (
            <p className="text-sm text-amber-600 dark:text-amber-400">
              Connect Google Sheets to persist your goals. Changes won&apos;t be saved until then.
            </p>
          )}
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={pending || disabled || hasErrors} size="lg">
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              Save goals
            </Button>
            {saved && !pending && <span className="text-sm font-medium text-primary">Saved!</span>}
          </div>
        </>
      )}
    </form>
  );
}

function RangeInput({
  id,
  icon,
  caption,
  value,
  onChange,
  readOnly,
  invalid,
  emphasized,
}: {
  id: string;
  icon: React.ReactNode;
  caption: string;
  value: string;
  onChange: (v: string) => void;
  readOnly: boolean;
  invalid: boolean;
  emphasized: boolean;
}) {
  return (
    <div className="space-y-1">
      <Label
        htmlFor={id}
        className={
          emphasized
            ? "flex items-center gap-1 text-xs font-medium text-foreground"
            : "flex items-center gap-1 text-xs font-normal text-muted-foreground"
        }
      >
        {icon}
        {caption}
      </Label>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        placeholder="—"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        readOnly={readOnly}
        aria-invalid={invalid}
        className={
          (invalid ? "border-destructive focus-visible:ring-destructive/40 " : "") +
          (readOnly ? "cursor-default opacity-75" : "")
        }
      />
    </div>
  );
}
