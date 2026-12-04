"use server";

import { randomUUID } from "crypto";
import { revalidatePath, updateTag } from "next/cache";
import { cookies } from "next/headers";
import { generateObject } from "ai";
import {
  mealModel,
  mealProviderOptions,
  isAIConfigured,
  recordModelUsage,
  EVIDENCE_GUARDRAIL,
} from "@/lib/ai";
import { appendLog, deleteLog } from "@/lib/sheets";
import { SHEETS_TAGS } from "@/lib/queries";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";

async function assertEditRole(): Promise<void> {
  const editPasscode = process.env.APP_PASSCODE;
  if (!editPasscode) return; // app is open — no restriction

  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  if (role !== "edit") {
    throw new Error("Edit access required. Please unlock with the edit passcode.");
  }
}
import {
  mealSchema,
  mealRefinementSchema,
  type MealAnalysis,
  type MealRefinement,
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
 * A single base64 image, wrapped in an object on purpose.
 *
 * Server Actions decode their arguments through React Flight, which sums the
 * character length of any string held *directly* in an array against a fixed
 * ~1,000,000 safety limit ("Maximum array nesting exceeded"). Large base64
 * photos in a plain `string[]` blow past that. Strings held as object
 * properties are exempt, so each image rides inside `{ data }`.
 */
export interface ImageInput {
  data: string;
}

function toBase64List(images?: ImageInput[] | null): string[] {
  return images?.map((i) => i?.data).filter(Boolean) ?? [];
}

/**
 * Uses the configured OpenAI vision model + generateObject to estimate the
 * nutritional profile of a meal from one or more images and/or free-text notes.
 * Multiple images (e.g. different angles) improve accuracy.
 */
export async function analyzeMealImage(
  imageInputs: ImageInput[],
  userNotes?: string,
): Promise<AnalyzeResult> {
  if (!isAIConfigured()) {
    return {
      ok: false,
      error:
        "OpenAI is not configured. Set OPENAI_API_KEY to enable AI analysis.",
    };
  }

  const images = toBase64List(imageInputs);
  if (images.length === 0 && !userNotes?.trim()) {
    return { ok: false, error: "Provide a photo or a description to analyze." };
  }

  const content: Array<
    { type: "text"; text: string } | { type: "image"; image: string }
  > = [
    {
      type: "text",
      text:
        `User notes: ${userNotes?.trim() || "None"}` +
        (images.length > 1
          ? `\n\nThe ${images.length} images show the SAME meal from different angles — combine them into a single estimate, do not sum them.`
          : ""),
    },
  ];

  for (const image of images) {
    content.push({ type: "image", image });
  }

  try {
    const { object, usage } = await generateObject({
      model: mealModel,
      schema: mealSchema,
      providerOptions: mealProviderOptions,
      messages: [
        {
          role: "system",
          content:
            "You are an expert nutritionist. Analyze the provided image(s) of food or a menu. " +
            "When multiple images are given, they depict the same meal from different angles — " +
            "treat them as one meal and produce a single combined estimate.\n\n" +
            "FIRST, before estimating, carefully scan every image for printed text: nutrition " +
            "facts panels, ingredient lists, serving sizes, net weight, and brand or product " +
            "names on packaging, wrappers, cups, or menus. Read that text and prefer the printed " +
            "values over eyeballing the portion. If a nutrition label is visible, derive the " +
            "numbers from it (scaled to how much is actually shown/consumed), not from a generic guess.\n\n" +
            "If a specific branded or named product is identified — from the label OR the user's " +
            "notes — base the estimate on that product's known nutrition facts rather than a generic " +
            "approximation. Account for the visible quantity (number of servings, fraction eaten).\n\n" +
            "Estimate using standard serving sizes only when no label or specific product is available, " +
            "factoring in user notes. Return exact numbers. In `description`, briefly note key " +
            "assumptions (e.g. \"per label, 1 serving = 30g; ~2 servings shown\"). If only notes are " +
            "provided with no image, estimate from the notes.\n\n" +
            "`description` and `food_name` are different: `description` describes *this* serving and " +
            "keeps the quantity assumptions above, while `food_name` is a short reusable label for the " +
            "kind of food, used to save it to a reorderable catalog where quantity is tracked as a " +
            "separate field. Never put counts, weights, or portions in `food_name`.",
        },
        { role: "user", content },
      ],
    });

    await recordModelUsage("analyzeMealImage", images.length, usage);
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

export interface RefineTurn {
  role: "user" | "assistant";
  text: string;
}

export interface RefineResult {
  ok: boolean;
  data?: MealRefinement;
  error?: string;
}

/**
 * Lets the user challenge or question a pending estimate during review. Takes
 * the current (possibly hand-edited) estimate plus the user's plain-text
 * message and returns a re-evaluated estimate together with a short reply.
 * The original image is reused for grounding when available.
 */
export async function refineMealAnalysis(args: {
  current: MealAnalysis;
  message: string;
  userNotes?: string;
  base64Images?: ImageInput[] | null;
  history?: RefineTurn[];
}): Promise<RefineResult> {
  const { current, message, userNotes, base64Images, history } = args;

  if (!isAIConfigured()) {
    return {
      ok: false,
      error: "OpenAI is not configured. Set OPENAI_API_KEY to enable AI analysis.",
    };
  }

  if (!message.trim()) {
    return { ok: false, error: "Type a question or challenge for the AI." };
  }

  const images = toBase64List(base64Images);

  const content: Array<
    { type: "text"; text: string } | { type: "image"; image: string }
  > = [
    {
      type: "text",
      text:
        `Original notes: ${userNotes?.trim() || "None"}\n` +
        `Current estimate (may include my manual edits):\n` +
        `${JSON.stringify(current)}\n\n` +
        `My message: ${message.trim()}`,
    },
  ];

  for (const image of images) {
    content.push({ type: "image", image });
  }

  try {
    const { object, usage } = await generateObject({
      model: mealModel,
      schema: mealRefinementSchema,
      providerOptions: mealProviderOptions,
      messages: [
        {
          role: "system",
          content:
            "You are an expert nutritionist reviewing a meal estimate you previously produced. " +
            "The user may challenge your numbers, push back, or ask for more detail or clarification. " +
            "Carefully re-evaluate. Re-examine any images for nutrition labels, packaging text, and " +
            "brand/product names, and prefer printed label values or a named product's known nutrition " +
            "facts over generic serving-size guesses. If a change is warranted, adjust the numbers; if " +
            "your estimate is sound, keep it and explain why. Always return the COMPLETE updated estimate " +
            "(all fields), and put a concise, friendly 1-3 sentence response in `reply` that directly " +
            "addresses the user's message.\n\n" +
            "`food_name` is a short, quantity-agnostic label for the kind of food (no counts, weights, " +
            "or portions) — keep it stable across turns unless the user tells you the food itself was " +
            "misidentified. Adjusting the amount changes `description` and the numbers, not `food_name`.\n\n" +
            EVIDENCE_GUARDRAIL,
        },
        ...(history ?? []).map((t) => ({ role: t.role, content: t.text })),
        { role: "user" as const, content },
      ],
    });

    await recordModelUsage("refineMealAnalysis", images.length, usage);
    return { ok: true, data: object };
  } catch (err) {
    console.error("refineMealAnalysis failed", err);
    return {
      ok: false,
      error:
        err instanceof Error ? `AI refinement failed: ${err.message}` : "AI refinement failed.",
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
  fibre_g: number;
  location?: string;
  /** ISO string of when the meal was eaten. Defaults to now. */
  timestamp?: string;
  /**
   * The local YYYY-MM-DD the meal was eaten on, as computed by the browser. Day
   * views derive their own key from `timestamp` in the viewer's zone, so this is
   * only for keeping the sheet's `date` column readable — deriving it here would
   * stamp it with the deploy region's day.
   */
  date?: string;
}): Promise<SaveResult> {
  await assertEditRole();
  const parsed = input.timestamp ? new Date(input.timestamp) : new Date();
  const when = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const localDate =
    input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : toDateKey(when);
  const log: MealLog = {
    id: randomUUID(),
    timestamp: when.toISOString(),
    date: localDate,
    meal_type: input.meal_type || mealTypeForHour(when.getHours()),
    description: input.description.trim() || "Untitled meal",
    calories: Math.max(0, Math.round(input.calories)),
    protein_g: Math.max(0, Math.round(input.protein_g)),
    carbs_g: Math.max(0, Math.round(input.carbs_g)),
    fats_g: Math.max(0, Math.round(input.fats_g)),
    cholesterol_mg: Math.max(0, Math.round(input.cholesterol_mg)),
    fibre_g: Math.max(0, Math.round(input.fibre_g)),
    location: input.location?.trim() ?? "",
  };

  try {
    await appendLog(log);
    updateTag(SHEETS_TAGS.logs);
    revalidatePath("/");
    revalidatePath("/log");
    revalidatePath("/trends");
    // The logger now stays on /add after a save, so this page needs busting too.
    revalidatePath("/add");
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
    await assertEditRole();
    await deleteLog(id);
    updateTag(SHEETS_TAGS.logs);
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
