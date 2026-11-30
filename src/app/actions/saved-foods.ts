"use server";

import { randomUUID } from "crypto";
import { revalidatePath, updateTag } from "next/cache";
import { cookies } from "next/headers";
import { appendSavedFood, deleteSavedFood, touchSavedFoodUsage } from "@/lib/sheets";
import { SHEETS_TAGS } from "@/lib/queries";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";
import type { MealType, SavedFood } from "@/lib/types";

async function assertEditRole(): Promise<void> {
  const editPasscode = process.env.APP_PASSCODE;
  if (!editPasscode) return;

  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  if (role !== "edit") {
    throw new Error("Edit access required. Please unlock with the edit passcode.");
  }
}

export interface SavedFoodResult {
  ok: boolean;
  error?: string;
}

/** Adds a new food to the catalog. */
export async function createSavedFood(input: {
  name: string;
  meal_type: MealType;
  location?: string;
  serving_unit: string;
  serving_size: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fats_g: number;
  cholesterol_mg: number;
  fibre_g: number;
}): Promise<SavedFoodResult> {
  const name = input.name.trim();
  const servingUnit = input.serving_unit.trim();
  if (!name) return { ok: false, error: "Give this food a name." };
  if (!servingUnit) return { ok: false, error: "Set a unit (e.g. portion, g, ml)." };
  if (!(input.serving_size > 0)) return { ok: false, error: "Set a quantity greater than 0." };

  const food: SavedFood = {
    id: randomUUID(),
    name,
    meal_type: input.meal_type,
    location: input.location?.trim() ?? "",
    serving_unit: servingUnit,
    serving_size: input.serving_size,
    calories: Math.max(0, input.calories),
    protein_g: Math.max(0, input.protein_g),
    carbs_g: Math.max(0, input.carbs_g),
    fats_g: Math.max(0, input.fats_g),
    cholesterol_mg: Math.max(0, input.cholesterol_mg),
    fibre_g: Math.max(0, input.fibre_g),
    usage_count: 0,
    last_used_at: "",
    created_at: new Date().toISOString(),
  };

  try {
    await assertEditRole();
    await appendSavedFood(food);
    updateTag(SHEETS_TAGS.savedFoods);
    revalidatePath("/add");
    revalidatePath("/foods");
    return { ok: true };
  } catch (err) {
    console.error("createSavedFood failed", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to save the food.",
    };
  }
}

/** Removes a saved food by id. */
export async function removeSavedFood(id: string): Promise<SavedFoodResult> {
  try {
    await assertEditRole();
    await deleteSavedFood(id);
    updateTag(SHEETS_TAGS.savedFoods);
    revalidatePath("/add");
    revalidatePath("/foods");
    return { ok: true };
  } catch (err) {
    console.error("removeSavedFood failed", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to delete the food.",
    };
  }
}

/**
 * Bumps a saved food's usage stats after it's picked and logged. Best-effort —
 * failures are logged but never surfaced, since the meal itself already saved.
 */
export async function recordSavedFoodUsage(id: string): Promise<void> {
  try {
    await touchSavedFoodUsage(id);
    updateTag(SHEETS_TAGS.savedFoods);
  } catch (err) {
    console.error("recordSavedFoodUsage failed", err);
  }
}
