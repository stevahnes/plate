"use server";

import { randomUUID } from "crypto";
import { cookies } from "next/headers";
import { appendCoachFeedback } from "@/lib/sheets";
import { MODEL_ID } from "@/lib/ai";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";
import { toDateKey } from "@/lib/utils";
import type { CoachFeedbackSource, CoachRating } from "@/lib/types";

async function assertEditRole(): Promise<void> {
  const editPasscode = process.env.APP_PASSCODE;
  if (!editPasscode) return;
  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  if (role !== "edit") {
    throw new Error("Edit access required. Please unlock with the edit passcode.");
  }
}

export interface LogFeedbackResult {
  ok: boolean;
  error?: string;
}

/** Records a thumbs rating (+ optional reason) on an AI coach suggestion. */
export async function logCoachFeedback(input: {
  source: CoachFeedbackSource;
  rating: CoachRating;
  suggestion: string;
  headline?: string;
  reason?: string;
  context?: string;
}): Promise<LogFeedbackResult> {
  try {
    await assertEditRole();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Edit access required." };
  }

  try {
    const now = new Date();
    await appendCoachFeedback({
      id: randomUUID(),
      timestamp: now.toISOString(),
      date: toDateKey(now),
      source: input.source,
      model: MODEL_ID,
      rating: input.rating,
      reason: (input.reason ?? "").trim(),
      headline: (input.headline ?? "").trim(),
      suggestion: (input.suggestion ?? "").trim(),
      context: (input.context ?? "").trim(),
    });
    return { ok: true };
  } catch (err) {
    console.error("logCoachFeedback failed", err);
    return { ok: false, error: err instanceof Error ? err.message : "Couldn't save your feedback." };
  }
}
