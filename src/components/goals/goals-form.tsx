"use client";

import { useState, useTransition } from "react";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveGoals } from "@/app/actions/goals";
import { MACROS } from "@/lib/macros";
import type { Goals } from "@/lib/types";

type FormState = Record<(typeof MACROS)[number]["goalKey"], string>;

export function GoalsForm({
  initial,
  disabled,
  readOnly = false,
}: {
  initial: Goals;
  disabled: boolean;
  readOnly?: boolean;
}) {
  const [values, setValues] = useState<FormState>(() => ({
    target_calories: String(initial.target_calories),
    target_protein_g: String(initial.target_protein_g),
    target_carbs_g: String(initial.target_carbs_g),
    target_fats_g: String(initial.target_fats_g),
    target_cholesterol_mg: String(initial.target_cholesterol_mg),
  }));
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function update(key: keyof FormState, v: string) {
    setValues((prev) => ({ ...prev, [key]: v }));
    setSaved(false);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await saveGoals({
        target_calories: Number(values.target_calories) || 0,
        target_protein_g: Number(values.target_protein_g) || 0,
        target_carbs_g: Number(values.target_carbs_g) || 0,
        target_fats_g: Number(values.target_fats_g) || 0,
        target_cholesterol_mg: Number(values.target_cholesterol_mg) || 0,
      });
      if (res.ok) {
        setSaved(true);
      } else {
        setError(res.error ?? "Failed to save goals.");
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        {MACROS.map((m) => (
          <div key={m.key} className="space-y-1.5">
            <Label htmlFor={m.goalKey} className="flex items-center gap-2">
              <span className="size-2.5 rounded-full" style={{ backgroundColor: m.color }} />
              {m.label} <span className="text-muted-foreground">({m.unit})</span>
            </Label>
            <Input
              id={m.goalKey}
              type="number"
              inputMode="numeric"
              min={0}
              value={values[m.goalKey]}
              onChange={(e) => update(m.goalKey, e.target.value)}
              readOnly={readOnly}
              className={readOnly ? "cursor-default opacity-75" : undefined}
            />
          </div>
        ))}
      </div>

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
            <Button type="submit" disabled={pending || disabled} size="lg">
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              Save goals
            </Button>
            {saved && !pending && (
              <span className="text-sm font-medium text-primary">Saved!</span>
            )}
          </div>
        </>
      )}
    </form>
  );
}
