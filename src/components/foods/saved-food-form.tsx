"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { createSavedFood } from "@/app/actions/saved-foods";
import { MACROS } from "@/lib/macros";
import { MEAL_TYPES, type MacroKey, type MealType } from "@/lib/types";

type FormState = Record<MacroKey, string>;

const EMPTY_MACROS: FormState = {
  calories: "",
  protein_g: "",
  carbs_g: "",
  fats_g: "",
  cholesterol_mg: "",
  fibre_g: "",
};

export function SavedFoodForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [mealType, setMealType] = useState<MealType>("Snack");
  const [location, setLocation] = useState("");
  const [servingUnit, setServingUnit] = useState("");
  const [servingSize, setServingSize] = useState("1");
  const [macros, setMacros] = useState<FormState>(EMPTY_MACROS);
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateMacro(key: MacroKey, value: string) {
    setMacros((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);

    startTransition(async () => {
      try {
        const res = await createSavedFood({
          name,
          meal_type: mealType,
          location,
          serving_unit: servingUnit,
          serving_size: Number(servingSize) || 0,
          calories: Number(macros.calories) || 0,
          protein_g: Number(macros.protein_g) || 0,
          carbs_g: Number(macros.carbs_g) || 0,
          fats_g: Number(macros.fats_g) || 0,
          cholesterol_mg: Number(macros.cholesterol_mg) || 0,
          fibre_g: Number(macros.fibre_g) || 0,
        });
        if (res.ok) {
          setSaved(true);
          setName("");
          setLocation("");
          setServingUnit("");
          setServingSize("1");
          setMacros(EMPTY_MACROS);
          router.refresh();
        } else {
          setError(res.error ?? "Failed to save the food.");
        }
      } catch (err) {
        console.error("createSavedFood failed", err);
        setError(err instanceof Error ? err.message : "Failed to save the food.");
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="food_name">Name</Label>
        <Input
          id="food_name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. EPIKebabs — Chicken Kebab Wrap"
          required
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="food_meal_type">Meal type</Label>
          <Select
            id="food_meal_type"
            value={mealType}
            onChange={(e) => setMealType(e.target.value as MealType)}
          >
            {MEAL_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="food_location">Location (optional)</Label>
          <Input
            id="food_location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Optional"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="food_unit">Unit</Label>
          <Input
            id="food_unit"
            value={servingUnit}
            onChange={(e) => setServingUnit(e.target.value)}
            placeholder="e.g. portion, piece, g, ml"
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="food_size">Quantity</Label>
          <Input
            id="food_size"
            type="number"
            inputMode="decimal"
            min={0}
            value={servingSize}
            onChange={(e) => setServingSize(e.target.value)}
            required
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        The macros below are for that quantity/unit — e.g. 1 portion, or 100 ml.
      </p>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {MACROS.map((m) => (
          <div key={m.key} className="space-y-1.5">
            <Label htmlFor={`food_${m.key}`} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full" style={{ backgroundColor: m.color }} />
              {m.label}
              <span className="text-muted-foreground">({m.unit})</span>
            </Label>
            <Input
              id={`food_${m.key}`}
              type="number"
              inputMode="numeric"
              min={0}
              value={macros[m.key]}
              onChange={(e) => updateMacro(m.key, e.target.value)}
            />
          </div>
        ))}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending} size="lg">
          {pending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Plus className="size-4" />
          )}
          Add food
        </Button>
        {saved && !pending && (
          <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">
            <Check className="size-4" />
            Saved!
          </span>
        )}
      </div>
    </form>
  );
}
