import {
  Sunrise,
  Sandwich,
  UtensilsCrossed,
  Cookie,
  CupSoda,
  type LucideIcon,
} from "lucide-react";
import type { MealType } from "@/lib/types";

/**
 * Per-meal-type visual identity — an icon and an accent color token — so the
 * Daily Log's groups are distinguishable at a glance. Colors reference the
 * `--meal-*` tokens defined in globals.css (themed for light/dark).
 */
export const MEAL_TYPE_META: Record<MealType, { icon: LucideIcon; color: string }> = {
  Breakfast: { icon: Sunrise, color: "var(--meal-breakfast)" },
  Lunch: { icon: Sandwich, color: "var(--meal-lunch)" },
  Dinner: { icon: UtensilsCrossed, color: "var(--meal-dinner)" },
  Snack: { icon: Cookie, color: "var(--meal-snack)" },
  Drinks: { icon: CupSoda, color: "var(--meal-drinks)" },
};
