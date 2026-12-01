import { NextResponse } from "next/server";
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
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

const coachSchema = z.object({
  headline: z
    .string()
    .describe("A 2-5 word verdict, e.g. 'Grab some protein', 'Skip the snack', 'You're on track'."),
  advice: z
    .string()
    .describe("A friendly, specific 1-4 sentence coaching reply (markdown) grounded in the context."),
});

export async function POST(request: Request) {
  // The coach is an edit-only feature — view-only sessions can't burn AI tokens.
  if (process.env.APP_PASSCODE) {
    const store = await cookies();
    const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
    if (role !== "edit") {
      return NextResponse.json({ error: "Edit access required to ask the coach." }, { status: 403 });
    }
  }

  if (!isAIConfigured()) {
    return NextResponse.json({ error: "AI is not configured. Set OPENAI_API_KEY." }, { status: 503 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    prompt?: unknown;
    hour?: unknown;
    localTime?: unknown;
    tz?: unknown;
  };

  const prompt =
    (typeof body.prompt === "string" && body.prompt.trim()) || "What should I do right now?";
  const hourNum = Number(body.hour);
  const hour =
    Number.isInteger(hourNum) && hourNum >= 0 && hourNum <= 23 ? hourNum : new Date().getHours();
  const localTime = typeof body.localTime === "string" ? body.localTime.trim() : "";

  try {
    const { contextText, remaining, timeOfDay } = await buildCoachContext({
      tz: body.tz,
      hour,
      localTime,
    });

    const { object, usage } = await generateObject({
      model: mealModel,
      schema: coachSchema,
      providerOptions: mealProviderOptions,
      messages: [
        {
          role: "system",
          content:
            "You are the user's personal nutrition & wellness coach. They send a free-form message " +
            "(e.g. 'I'm feeling peckish', 'what should I eat', 'how am I doing', 'can I drink tonight?'). " +
            "Reply like a sharp, encouraging coach texting a client: concrete, practical, zero filler, " +
            "1-4 short sentences.\n\n" +
            "Ground EVERY answer in the context provided:\n" +
            "- Time of day: follow the time guidance strictly; never push a heavy meal late at night.\n" +
            "- Today vs goals: if a macro is below its floor (especially protein), steer toward closing it; " +
            "if at/over a ceiling (calories, fat, cholesterol), steer toward a light/near-zero option or skipping.\n" +
            "- Week pacing: if they're on pace to exceed a ceiling or behind a floor, factor that in.\n" +
            "- Workouts today: if they trained, account for recovery/refuelling (protein, overall fuel).\n" +
            "- Their current focus: keep it front of mind.\n\n" +
            "It is completely valid to advise NOT eating (water/herbal tea), to suggest a walk, hydration, or " +
            "timing. When you name a food, be specific and realistic for the hour, and don't just repeat what " +
            "they already ate today — complement it. Never invent numbers; use the figures given. If the " +
            "message isn't about food, still coach helpfully toward their goals.\n\n" +
            EVIDENCE_GUARDRAIL,
        },
        {
          role: "user",
          content: `The user says: "${prompt}"\n\n--- CONTEXT ---\n${contextText}`,
        },
      ],
    });

    await recordModelUsage("coach", 0, usage);

    return NextResponse.json({
      headline: object.headline,
      advice: object.advice,
      remaining,
      timeOfDay,
    });
  } catch (err) {
    console.error("coach route failed", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to reach the coach." },
      { status: 500 },
    );
  }
}
