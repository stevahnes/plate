"use server";

import { revalidatePath, updateTag } from "next/cache";
import { cookies } from "next/headers";
import { saveSettings } from "@/lib/sheets";
import { SHEETS_TAGS } from "@/lib/queries";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";
import { normalizeWeekSplit } from "@/lib/week-plan";
import type { WeekSplitPolicy } from "@/lib/types";

async function assertEditRole(): Promise<void> {
  const editPasscode = process.env.APP_PASSCODE;
  if (!editPasscode) return;

  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  if (role !== "edit") {
    throw new Error("Edit access required. Please unlock with the edit passcode.");
  }
}

export interface WeekSplitResult {
  ok: boolean;
  /** The policy as stored, after clamping — the form re-syncs to this. */
  policy?: WeekSplitPolicy;
  error?: string;
}

/**
 * Saves the weekday/weekend split policy onto the single Settings row.
 *
 * `saveSettings` merges, so the live weekly focus stored alongside it is left
 * untouched. The payload is clamped by `normalizeWeekSplit` before it is written
 * *and* again on read, so a value can never escape its range in either direction.
 */
export async function saveWeekSplit(input: WeekSplitPolicy): Promise<WeekSplitResult> {
  const policy = normalizeWeekSplit(input);

  try {
    await assertEditRole();
    await saveSettings({ weekSplit: policy });
    updateTag(SHEETS_TAGS.settings);
    // Every surface that renders a day against its goals.
    revalidatePath("/");
    revalidatePath("/goals");
    revalidatePath("/log");
    revalidatePath("/trends");
    return { ok: true, policy };
  } catch (err) {
    console.error("saveWeekSplit failed", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to save the week plan.",
    };
  }
}
