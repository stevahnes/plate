import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { appendGoals, appendLog, ensureSheets, isSheetsConfigured } from "@/lib/sheets";
import { mealTypeForHour, toDateKey } from "@/lib/utils";
import { DEFAULT_GOALS, type MealLog, type MealType } from "@/lib/types";

export const dynamic = "force-dynamic";

interface Template {
  type: MealType;
  hour: number;
  description: string;
  location: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fats_g: number;
  cholesterol_mg: number;
  fibre_g: number;
}

const TEMPLATES: Template[] = [
  { type: "Breakfast", hour: 8, description: "Greek yogurt with granola and berries", location: "Home", calories: 320, protein_g: 22, carbs_g: 40, fats_g: 8, cholesterol_mg: 15, fibre_g: 6 },
  { type: "Breakfast", hour: 8, description: "Two scrambled eggs, avocado toast", location: "Home", calories: 430, protein_g: 20, carbs_g: 30, fats_g: 26, cholesterol_mg: 370, fibre_g: 8 },
  { type: "Lunch", hour: 13, description: "Grilled chicken Caesar salad", location: "Cafe", calories: 540, protein_g: 42, carbs_g: 20, fats_g: 32, cholesterol_mg: 105, fibre_g: 5 },
  { type: "Lunch", hour: 13, description: "Chicken pho with herbs", location: "Pho House", calories: 480, protein_g: 35, carbs_g: 55, fats_g: 10, cholesterol_mg: 70, fibre_g: 4 },
  { type: "Dinner", hour: 19, description: "Salmon, quinoa, roasted veggies", location: "Home", calories: 620, protein_g: 44, carbs_g: 45, fats_g: 28, cholesterol_mg: 95, fibre_g: 9 },
  { type: "Dinner", hour: 20, description: "Beef stir-fry with rice", location: "Home", calories: 700, protein_g: 38, carbs_g: 70, fats_g: 26, cholesterol_mg: 110, fibre_g: 6 },
  { type: "Snack", hour: 16, description: "Protein shake and a banana", location: "Gym", calories: 240, protein_g: 28, carbs_g: 25, fats_g: 3, cholesterol_mg: 10, fibre_g: 3 },
  { type: "Snack", hour: 16, description: "Handful of almonds", location: "Office", calories: 170, protein_g: 6, carbs_g: 6, fats_g: 15, cholesterol_mg: 0, fibre_g: 3 },
  { type: "Snack", hour: 15, description: "Dark chocolate and a flat white", location: "Cafe", calories: 260, protein_g: 6, carbs_g: 26, fats_g: 15, cholesterol_mg: 12, fibre_g: 2 },
  { type: "Drinks", hour: 21, description: "Glass of red wine", location: "Home", calories: 125, protein_g: 0, carbs_g: 4, fats_g: 0, cholesterol_mg: 0, fibre_g: 0 },
];

function jitter(value: number, pct = 0.12): number {
  const delta = value * pct;
  return Math.round(value + (Math.random() * 2 - 1) * delta);
}

export async function POST() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Seeding is disabled in production." }, { status: 403 });
  }
  if (!isSheetsConfigured()) {
    return NextResponse.json(
      { error: "Google Sheets is not configured. Set the GOOGLE_* env vars first." },
      { status: 503 }
    );
  }

  try {
    await ensureSheets();

    await appendGoals({ ...DEFAULT_GOALS, timestamp: new Date().toISOString() });

    let count = 0;
    const today = new Date();
    for (let i = 13; i >= 0; i--) {
      const day = new Date(today);
      day.setDate(today.getDate() - i);

      // 2–4 meals per day, drawn from the templates.
      const mealsToday = 2 + Math.floor(Math.random() * 3);
      const picks = [...TEMPLATES].sort(() => Math.random() - 0.5).slice(0, mealsToday);

      for (const t of picks) {
        const ts = new Date(day);
        ts.setHours(t.hour, Math.floor(Math.random() * 50), 0, 0);
        const log: MealLog = {
          id: randomUUID(),
          timestamp: ts.toISOString(),
          date: toDateKey(ts),
          meal_type: t.type || mealTypeForHour(t.hour),
          description: t.description,
          calories: jitter(t.calories),
          protein_g: jitter(t.protein_g),
          carbs_g: jitter(t.carbs_g),
          fats_g: jitter(t.fats_g),
          cholesterol_mg: jitter(t.cholesterol_mg),
          fibre_g: jitter(t.fibre_g),
          location: t.location,
        };
        await appendLog(log);
        count++;
      }
    }

    return NextResponse.json({ ok: true, message: `Seeded ${count} meals across 14 days.` });
  } catch (err) {
    console.error("seed failed", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Seeding failed." },
      { status: 500 }
    );
  }
}
