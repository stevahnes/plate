"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { generateObject } from "ai";
import { mealModel, isAIConfigured } from "@/lib/ai";
import { appendLog, deleteLog } from "@/lib/sheets";
import {
  mealSchema,
  type MealAnalysis,
  type MealLog,
  type MealType,
} from "@/lib/types";
import { mealTypeForHour, toDateKey } from "@/lib/utils";

export interface AnalyzeResult {
  ok: boolean;
  data?: MealAnalysis;
  error?: string;
}

/**
 * Uses gpt-4.1-mini vision + generateObject to estimate the nutritional
 * profile of a meal from an image and/or free-text notes.
 */
export async function analyzeMealImage(
  base64Image: string | null,
  userNotes?: string,
): Promise<AnalyzeResult> {
  if (!isAIConfigured()) {
    return {
      ok: false,
      error:
        "OpenAI is not configured. Set OPENAI_API_KEY to enable AI analysis.",
    };
  }

  if (!base64Image && !userNotes?.trim()) {
    return { ok: false, error: "Provide a photo or a description to analyze." };
  }

  const content: Array<
    { type: "text"; text: string } | { type: "image"; image: string }
  > = [{ type: "text", text: `User notes: ${userNotes?.trim() || "None"}` }];

  if (base64Image) {
    content.push({ type: "image", image: base64Image });
  }

  try {
    const { object } = await generateObject({
      model: mealModel,
      schema: mealSchema,
      messages: [
        {
          role: "system",
          content:
            "You are an expert nutritionist. Analyze the provided image of food or a menu. " +
            "Estimate the nutritional content based on standard serving sizes, factoring in user notes. " +
            "Return exact numbers. If only notes are provided with no image, estimate from the notes.",
        },
        { role: "user", content },
      ],
    });

    return { ok: true, data: object };
  } catch (err) {
    console.error("analyzeMealImage failed", err);
    return {
      ok: false,
      error:
        err instanceof Error
          ? `AI analysis failed: ${err.message}`
          : "AI analysis failed.",
    };
  }
}

export interface SaveResult {
  ok: boolean;
  error?: string;
}

/** Persists a confirmed meal to the Logs sheet. */
export async function saveLog(input: {
  meal_type: MealType;
  description: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fats_g: number;
  cholesterol_mg: number;
  location?: string;
  /** ISO string of when the meal was eaten. Defaults to now. */
  timestamp?: string;
}): Promise<SaveResult> {
  const parsed = input.timestamp ? new Date(input.timestamp) : new Date();
  const when = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const log: MealLog = {
    id: randomUUID(),
    timestamp: when.toISOString(),
    date: toDateKey(when),
    meal_type: input.meal_type || mealTypeForHour(when.getHours()),
    description: input.description.trim() || "Untitled meal",
    calories: Math.max(0, Math.round(input.calories)),
    protein_g: Math.max(0, Math.round(input.protein_g)),
    carbs_g: Math.max(0, Math.round(input.carbs_g)),
    fats_g: Math.max(0, Math.round(input.fats_g)),
    cholesterol_mg: Math.max(0, Math.round(input.cholesterol_mg)),
    location: input.location?.trim() ?? "",
  };

  try {
    await appendLog(log);
    revalidatePath("/");
    revalidatePath("/log");
    revalidatePath("/trends");
    return { ok: true };
  } catch (err) {
    console.error("saveLog failed", err);
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to save the meal to Google Sheets.",
    };
  }
}

/** Removes a meal log by id. */
export async function removeLog(id: string): Promise<SaveResult> {
  try {
    await deleteLog(id);
    revalidatePath("/");
    revalidatePath("/log");
    revalidatePath("/trends");
    return { ok: true };
  } catch (err) {
    console.error("removeLog failed", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to delete the meal.",
    };
  }
}
