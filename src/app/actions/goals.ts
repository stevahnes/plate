"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { appendGoals } from "@/lib/sheets";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";
import type { Goals } from "@/lib/types";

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

/** Appends a new goals row (newest row is treated as active). */
export async function saveGoals(input: {
  target_calories: number;
  target_protein_g: number;
  target_carbs_g: number;
  target_fats_g: number;
  target_cholesterol_mg: number;
}): Promise<GoalsResult> {
  const goals: Goals = {
    timestamp: new Date().toISOString(),
    target_calories: Math.max(0, Math.round(input.target_calories)),
    target_protein_g: Math.max(0, Math.round(input.target_protein_g)),
    target_carbs_g: Math.max(0, Math.round(input.target_carbs_g)),
    target_fats_g: Math.max(0, Math.round(input.target_fats_g)),
    target_cholesterol_mg: Math.max(0, Math.round(input.target_cholesterol_mg)),
  };

  try {
    await assertEditRole();
    await appendGoals(goals);
    revalidatePath("/");
    revalidatePath("/goals");
    return { ok: true };
  } catch (err) {
    console.error("saveGoals failed", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to save goals.",
    };
  }
}
