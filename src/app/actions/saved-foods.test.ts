import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/sheets", () => ({
  appendSavedFood: vi.fn().mockResolvedValue(undefined),
  deleteSavedFood: vi.fn().mockResolvedValue(true),
  touchSavedFoodUsage: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/auth", () => ({ AUTH_COOKIE: "pt_auth", getSessionRole: vi.fn(async () => "edit") }));
vi.mock("@/lib/queries", () => ({ SHEETS_TAGS: { savedFoods: "sheets:saved-foods" } }));

import { createSavedFood, recordSavedFoodUsage, removeSavedFood } from "./saved-foods";
import { appendSavedFood, touchSavedFoodUsage } from "@/lib/sheets";

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.APP_PASSCODE;
});

const valid = {
  name: "Rice",
  meal_type: "Lunch" as const,
  location: "",
  serving_unit: "g",
  serving_size: 100,
  calories: 130,
  protein_g: 2,
  carbs_g: 28,
  fats_g: 0,
  cholesterol_mg: 0,
  fibre_g: 1,
};

describe("createSavedFood", () => {
  it("validates name, unit, and serving size", async () => {
    expect((await createSavedFood({ ...valid, name: " " })).ok).toBe(false);
    expect((await createSavedFood({ ...valid, serving_unit: "" })).ok).toBe(false);
    expect((await createSavedFood({ ...valid, serving_size: 0 })).ok).toBe(false);
  });

  it("appends a valid food", async () => {
    const res = await createSavedFood(valid);
    expect(res.ok).toBe(true);
    expect(appendSavedFood).toHaveBeenCalledWith(expect.objectContaining({ name: "Rice" }));
  });
});

describe("removeSavedFood", () => {
  it("deletes by id", async () => {
    expect((await removeSavedFood("f1")).ok).toBe(true);
  });
});

describe("recordSavedFoodUsage", () => {
  it("swallows persistence errors", async () => {
    vi.mocked(touchSavedFoodUsage).mockRejectedValueOnce(new Error("boom"));
    await expect(recordSavedFoodUsage("f1")).resolves.toBeUndefined();
  });
});