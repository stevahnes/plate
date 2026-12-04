import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("ai", () => ({ generateObject: vi.fn() }));
vi.mock("@/lib/ai", () => ({
  mealModel: {},
  mealProviderOptions: {},
  isAIConfigured: vi.fn(() => true),
  recordModelUsage: vi.fn().mockResolvedValue(undefined),
  EVIDENCE_GUARDRAIL: "G",
}));
vi.mock("@/lib/sheets", () => ({
  appendLog: vi.fn().mockResolvedValue(undefined),
  deleteLog: vi.fn().mockResolvedValue(true),
}));
vi.mock("@/lib/auth", () => ({ AUTH_COOKIE: "pt_auth", getSessionRole: vi.fn(async () => "edit") }));
vi.mock("@/lib/queries", () => ({ SHEETS_TAGS: { logs: "sheets:logs" } }));

import { analyzeMealImage, refineMealAnalysis, removeLog, saveLog } from "./meals";
import { generateObject } from "ai";
import { isAIConfigured } from "@/lib/ai";
import { appendLog, deleteLog } from "@/lib/sheets";
import { getSessionRole } from "@/lib/auth";

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.APP_PASSCODE;
});

const current = {
  meal_type: "Lunch" as const,
  description: "",
  food_name: "Salad",
  calories: 500,
  protein_g: 30,
  carbs_g: 40,
  fats_g: 20,
  cholesterol_mg: 50,
  fibre_g: 5,
};

describe("analyzeMealImage", () => {
  it("fails when AI is not configured", async () => {
    vi.mocked(isAIConfigured).mockReturnValueOnce(false);
    const res = await analyzeMealImage([{ data: "base64" }]);
    expect(res.ok).toBe(false);
  });

  it("fails with no image and no notes", async () => {
    const res = await analyzeMealImage([], "");
    expect(res.ok).toBe(false);
    expect(res.error).toContain("photo or a description");
  });

  it("returns the structured estimate on success", async () => {
    vi.mocked(generateObject).mockResolvedValueOnce({
      object: { meal_type: "Lunch", description: "Salad", food_name: "Salad", calories: 500, protein_g: 30, carbs_g: 40, fats_g: 20, cholesterol_mg: 50, fibre_g: 5 },
      usage: {},
    } as never);
    const res = await analyzeMealImage([{ data: "base64" }], "lunch");
    expect(res.ok).toBe(true);
    expect(res.data?.calories).toBe(500);
  });
});

describe("refineMealAnalysis", () => {
  it("requires a message", async () => {
    const res = await refineMealAnalysis({
      current,
      message: " ",
    });
    expect(res.ok).toBe(false);
  });

  it("fails when AI is not configured", async () => {
    vi.mocked(isAIConfigured).mockReturnValueOnce(false);
    const res = await refineMealAnalysis({ current, message: "hi" });
    expect(res.ok).toBe(false);
  });

  it("reuses images for grounding", async () => {
    vi.mocked(generateObject).mockResolvedValueOnce({
      object: { ...current, calories: 350, reply: "Trimmed." },
      usage: {},
    } as never);
    const res = await refineMealAnalysis({ current, message: "check", base64Images: [{ data: "img" }] });
    expect(res.ok).toBe(true);
  });

  it("includes conversation history", async () => {
    vi.mocked(generateObject).mockResolvedValueOnce({
      object: { ...current, calories: 350, reply: "Trimmed." },
      usage: {},
    } as never);
    const res = await refineMealAnalysis({
      current,
      message: "check",
      history: [{ role: "user", text: "more protein?" }],
    });
    expect(res.ok).toBe(true);
  });

  it("returns an error when refinement fails", async () => {
    vi.mocked(generateObject).mockRejectedValueOnce(new Error("model down"));
    const res = await refineMealAnalysis({ current, message: "check" });
    expect(res.ok).toBe(false);
    expect(res.error).toContain("AI refinement failed");
  });
});

describe("saveLog", () => {
  it("clamps negatives and appends a log", async () => {
    const res = await saveLog({
      meal_type: "Lunch", description: "Salad", calories: -5, protein_g: 30, carbs_g: 40,
      fats_g: 20, cholesterol_mg: 50, fibre_g: 5, location: "Cafe",
    });
    expect(res.ok).toBe(true);
    const appended = vi.mocked(appendLog).mock.calls[0][0];
    expect(appended.calories).toBe(0);
    expect(appended.meal_type).toBe("Lunch");
  });

  it("passes the edit gate when locked with the edit role", async () => {
    process.env.APP_PASSCODE = "pw";
    const res = await saveLog({ meal_type: "Lunch", description: "Salad", calories: 500, protein_g: 30, carbs_g: 40, fats_g: 20, cholesterol_mg: 50, fibre_g: 5 });
    expect(res.ok).toBe(true);
  });

  it("rejects a view-only session when locked", async () => {
    process.env.APP_PASSCODE = "pw";
    vi.mocked(getSessionRole).mockResolvedValueOnce("view");
    await expect(
      saveLog({ meal_type: "Lunch", description: "Salad", calories: 500, protein_g: 30, carbs_g: 40, fats_g: 20, cholesterol_mg: 50, fibre_g: 5 }),
    ).rejects.toThrow("Edit access");
  });

  it("returns an error when appending fails", async () => {
    vi.mocked(appendLog).mockRejectedValueOnce(new Error("sheet down"));
    const res = await saveLog({ meal_type: "Lunch", description: "Salad", calories: 500, protein_g: 30, carbs_g: 40, fats_g: 20, cholesterol_mg: 50, fibre_g: 5 });
    expect(res.ok).toBe(false);
    expect(res.error).toBe("sheet down");
  });
});

describe("removeLog", () => {
  it("deletes by id", async () => {
    expect((await removeLog("id1")).ok).toBe(true);
  });
});

describe("error branches", () => {
  it("analyzeMealImage returns an error when generation throws", async () => {
    vi.mocked(generateObject).mockRejectedValueOnce(new Error("model down"));
    const res = await analyzeMealImage([{ data: "base64" }]);
    expect(res.ok).toBe(false);
    expect(res.error).toContain("model down");
  });

  it("refineMealAnalysis returns the refined estimate on success", async () => {
    vi.mocked(generateObject).mockResolvedValueOnce({
      object: { meal_type: "Lunch", description: "Smaller", food_name: "Salad", calories: 350, protein_g: 20, carbs_g: 30, fats_g: 15, cholesterol_mg: 40, fibre_g: 4, reply: "Trimmed." },
      usage: {},
    } as never);
    const res = await refineMealAnalysis({
      current: { meal_type: "Lunch", description: "", food_name: "Salad", calories: 500, protein_g: 30, carbs_g: 40, fats_g: 20, cholesterol_mg: 50, fibre_g: 5 },
      message: "too big",
    });
    expect(res.ok).toBe(true);
    expect(res.data?.calories).toBe(350);
  });

  it("removeLog surfaces a delete failure", async () => {
    vi.mocked(deleteLog).mockRejectedValueOnce(new Error("sheet down"));
    const res = await removeLog("id1");
    expect(res.ok).toBe(false);
  });
});