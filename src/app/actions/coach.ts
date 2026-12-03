"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { generateObject } from "ai";
import {
  mealModel,
  mealProviderOptions,
  isAIConfigured,
  recordModelUsage,
  EVIDENCE_GUARDRAIL,
} from "@/lib/ai";
import { buildCoachContext } from "@/lib/coach-context";
import type { CoachTrigger } from "@/lib/types";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";

const stageSchema = z.object({
  headline: z.string().describe("A 2-5 word verdict for right now, e.g. 'Protein's lagging'."),
  advice: z
    .string()
    .describe("A proactive 1-3 sentence coaching nudge (markdown) for this moment in the day."),
});

export interface StageCoachingResult {
  ok: boolean;
  headline?: string;
  advice?: string;
  error?: string;
}

/**
 * Generates a coaching nudge in response to a real event (a meal or workout was
 * just logged). The client caches the result per `situationKey`, so this runs at
 * most once per meaningful change — never on bare clock ticks.
 */
export async function getStageCoaching(args: {
  tz: string;
  nowIso: string;
  trigger: CoachTrigger | null;
}): Promise<StageCoachingResult> {
  if (process.env.APP_PASSCODE) {
    const store = await cookies();
    const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
    if (role !== "edit") return { ok: false, error: "Edit access required." };
  }
  if (!isAIConfigured()) return { ok: false, error: "AI is not configured." };

  try {
    const { contextText, trigger: triggerBlock } = await buildCoachContext({
      tz: args.tz,
      nowIso: args.nowIso,
      trigger: args.trigger,
    });

    const triggerSystemLine = triggerBlock
      ? `\n\nThe user just logged something:\n${triggerBlock.line}\n${triggerBlock.guidance}`
      : "";

    const { object, usage } = await generateObject({
      model: mealModel,
      schema: stageSchema,
      providerOptions: mealProviderOptions,
      messages: [
        {
          role: "system",
          content:
            "You are the user's proactive nutrition & wellness coach checking in at a specific point in " +
            "their day. Without being asked, give ONE short, encouraging, concrete nudge for RIGHT NOW " +
            "(1-3 sentences), grounded in the context.\n\n" +
            "Guidance:\n" +
            "- Fit the day stage and time of day; never push a heavy meal late at night.\n" +
            "- If a macro is below its floor (especially protein), nudge toward closing it at the next meal; " +
            "if at/over a ceiling (calories, fat, cholesterol), steer lighter.\n" +
            "- If they logged a workout — especially right after one — prompt appropriate refuelling " +
            "(protein plus overall fuel), suited to the workout type.\n" +
            "- Factor in the week's pacing and their current focus.\n" +
            "- If everything is on track, say so briefly and encouragingly — do NOT invent problems.\n" +
            "Never invent numbers; use the figures given.\n\n" +
            EVIDENCE_GUARDRAIL +
            triggerSystemLine,
        },
        {
          role: "user",
          content: `--- CONTEXT ---\n${contextText}`,
        },
      ],
    });

    await recordModelUsage("stage-coach", 0, usage);
    return { ok: true, headline: object.headline, advice: object.advice };
  } catch (err) {
    console.error("getStageCoaching failed", err);
    return { ok: false, error: err instanceof Error ? err.message : "Couldn't reach the coach." };
  }
}