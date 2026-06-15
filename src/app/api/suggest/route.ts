import { NextResponse } from "next/server";
import { generateText } from "ai";
import { mealModel, isAIConfigured } from "@/lib/ai";
import { getActiveGoals, getLogsByDate } from "@/lib/sheets";
import { sumTotals } from "@/lib/nutrition";
import { toDateKey } from "@/lib/utils";

export const dynamic = "force-dynamic";

function timeOfDayLabel(hour: number): string {
  if (hour < 11) return "morning";
  if (hour < 15) return "midday";
  if (hour < 18) return "afternoon";
  if (hour < 22) return "evening";
  return "late night";
}

export async function GET(request: Request) {
  if (!isAIConfigured()) {
    return NextResponse.json(
      { error: "AI is not configured. Set OPENAI_API_KEY." },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const location = searchParams.get("location")?.trim() || "your area";

  try {
    const [goals, logs] = await Promise.all([
      getActiveGoals(),
      getLogsByDate(toDateKey()),
    ]);
    const totals = sumTotals(logs);

    const remainingCalories = Math.max(0, Math.round(goals.target_calories - totals.calories));
    const remainingProtein = Math.max(0, Math.round(goals.target_protein_g - totals.protein_g));
    const now = new Date();
    const timeOfDay = timeOfDayLabel(now.getHours());

    const { text } = await generateText({
      model: mealModel,
      prompt:
        `I have ${remainingCalories} calories and ${remainingProtein}g protein left today. ` +
        `It is currently ${timeOfDay}. Suggest a realistic, short meal idea for my area: ${location}. ` +
        `Keep it under 2 sentences.`,
    });

    return NextResponse.json({
      suggestion: text.trim(),
      remainingCalories,
      remainingProtein,
      timeOfDay,
    });
  } catch (err) {
    console.error("suggest route failed", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate suggestion." },
      { status: 500 }
    );
  }
}
