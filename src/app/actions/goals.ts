"use server";

import { revalidatePath, updateTag } from "next/cache";
import { cookies } from "next/headers";
import { appendGoals } from "@/lib/sheets";
import { SHEETS_TAGS } from "@/lib/queries";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";
import { MACROS } from "@/lib/macros";
import type { GoalRange, Goals, MacroKey } from "@/lib/types";

async function assertEditRole(): Promise<void> {
  const editPasscode = process.env.APP_PASSCODE;
  if (!editPasscode) return;

  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  if (role !== "edit") {
    throw new Error("Edit access required. Please unlock with the edit passcode.");
  }
}

export interface GoalsResult {
  ok: boolean;
  error?: string;
}

export type GoalsInput = Record<MacroKey, GoalRange>;

function sanitizeRange(range: GoalRange): GoalRange {
  return {
    min: Math.max(0, Math.round(range?.min || 0)),
    max: Math.max(0, Math.round(range?.max || 0)),
  };
}

/** Appends a new goals row (newest row is treated as active). */
export async function saveGoals(input: GoalsInput): Promise<GoalsResult> {
  const goals: Goals = {
    timestamp: new Date().toISOString(),
    calories: sanitizeRange(input.calories),
    protein_g: sanitizeRange(input.protein_g),
    carbs_g: sanitizeRange(input.carbs_g),
    fats_g: sanitizeRange(input.fats_g),
    cholesterol_mg: sanitizeRange(input.cholesterol_mg),
    fibre_g: sanitizeRange(input.fibre_g),
  };

  // A floor above a ceiling is contradictory — reject with a clear message.
  for (const m of MACROS) {
    const r = goals[m.key];
    if (r.min > 0 && r.max > 0 && r.min > r.max) {
      return {
        ok: false,
        error: `${m.label}: the floor (${r.min}) can't be higher than the ceiling (${r.max}).`,
      };
    }
  }

  try {
    await assertEditRole();
    await appendGoals(goals);
    updateTag(SHEETS_TAGS.goals);
    revalidatePath("/");
    revalidatePath("/goals");
    revalidatePath("/trends");
    return { ok: true };
  } catch (err) {
    console.error("saveGoals failed", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to save goals.",
    };
  }
}
