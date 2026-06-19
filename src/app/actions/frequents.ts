"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { getLogs, getFrequents, addFrequent, removeFrequent } from "@/lib/sheets";
import { computeFrequents, normalizeTokens, jaccard } from "@/lib/frequents";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";
import { FREQUENT_JACCARD, type FrequentMeal, type MealType } from "@/lib/types";

async function assertEditRole(): Promise<void> {
  const editPasscode = process.env.APP_PASSCODE;
  if (!editPasscode) return; // app is open — no restriction

  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  if (role !== "edit") {
    throw new Error("Edit access required. Please unlock with the edit passcode.");
  }
}

export interface FrequentMealsResult {
  frequent: FrequentMeal[];
  recent: FrequentMeal[];
}

/**
 * Builds the logger's reusable-meal lists: explicitly pinned meals first, then
 * auto-detected repeats from log history. Auto entries that match a pinned meal
 * (by token overlap) are dropped so each meal shows once (pinned wins).
 */
export async function getFrequentMeals(): Promise<FrequentMealsResult> {
  const [logs, pinned] = await Promise.all([getLogs(), getFrequents()]);
  const { frequent, recent } = computeFrequents(logs);

  const pinnedTokens = pinned.map((p) => normalizeTokens(p.description));
  const isPinned = (description: string): boolean => {
    const tokens = normalizeTokens(description);
    return pinnedTokens.some((p) => jaccard(tokens, p) >= FREQUENT_JACCARD);
  };

  return {
    frequent: [...pinned, ...frequent.filter((f) => !isPinned(f.description))],
    recent: recent.filter((r) => !isPinned(r.description)),
  };
}

export interface PinResult {
  ok: boolean;
  error?: string;
}

/** Pins a meal as an explicit frequent so it can be re-logged without AI. */
export async function pinFrequent(input: {
  name?: string;
  meal_type: MealType;
  description: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fats_g: number;
  cholesterol_mg: number;
}): Promise<PinResult> {
  try {
    await assertEditRole();
    const meal: FrequentMeal = {
      id: `pinned:${randomUUID()}`,
      name: input.name?.trim() || undefined,
      meal_type: input.meal_type,
      description: input.description.trim() || "Untitled meal",
      calories: Math.max(0, Math.round(input.calories)),
      protein_g: Math.max(0, Math.round(input.protein_g)),
      carbs_g: Math.max(0, Math.round(input.carbs_g)),
      fats_g: Math.max(0, Math.round(input.fats_g)),
      cholesterol_mg: Math.max(0, Math.round(input.cholesterol_mg)),
      source: "pinned",
      occurrences: 0,
      lastUsed: new Date().toISOString(),
    };
    await addFrequent(meal);
    revalidatePath("/add");
    return { ok: true };
  } catch (err) {
    console.error("pinFrequent failed", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to pin the meal.",
    };
  }
}

/** Removes a pinned frequent meal. */
export async function unpinFrequent(id: string): Promise<PinResult> {
  try {
    await assertEditRole();
    await removeFrequent(id);
    revalidatePath("/add");
    return { ok: true };
  } catch (err) {
    console.error("unpinFrequent failed", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to unpin the meal.",
    };
  }
}
