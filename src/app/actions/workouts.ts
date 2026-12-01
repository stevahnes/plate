"use server";

import { randomUUID } from "crypto";
import { revalidatePath, updateTag } from "next/cache";
import { cookies } from "next/headers";
import { appendWorkout } from "@/lib/sheets";
import { SHEETS_TAGS } from "@/lib/queries";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";
import { toDateKey } from "@/lib/utils";
import { WORKOUT_TYPES, type Workout, type WorkoutType } from "@/lib/types";

async function assertEditRole(): Promise<void> {
  const editPasscode = process.env.APP_PASSCODE;
  if (!editPasscode) return;
  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  if (role !== "edit") {
    throw new Error("Edit access required. Please unlock with the edit passcode.");
  }
}

export interface LogWorkoutResult {
  ok: boolean;
  error?: string;
}

/** Logs a single workout (type + optional note) and busts the workouts cache. */
export async function logWorkout(input: {
  type: WorkoutType;
  note?: string;
}): Promise<LogWorkoutResult> {
  try {
    await assertEditRole();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Edit access required." };
  }

  if (!WORKOUT_TYPES.includes(input.type)) {
    return { ok: false, error: "Unknown workout type." };
  }

  try {
    const now = new Date();
    const workout: Workout = {
      id: randomUUID(),
      timestamp: now.toISOString(),
      date: toDateKey(now),
      type: input.type,
      note: (input.note ?? "").trim(),
    };
    await appendWorkout(workout);
    updateTag(SHEETS_TAGS.workouts);
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    console.error("logWorkout failed", err);
    return { ok: false, error: err instanceof Error ? err.message : "Couldn't log the workout." };
  }
}
