import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/sheets", () => ({ appendGoals: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/auth", () => ({ AUTH_COOKIE: "pt_auth", getSessionRole: vi.fn(async () => "edit") }));
vi.mock("@/lib/queries", () => ({
  SHEETS_TAGS: { goals: "sheets:goals" },
}));

import { saveGoals } from "./goals";
import { appendGoals } from "@/lib/sheets";
import { getSessionRole } from "@/lib/auth";
import { DEFAULT_GOALS } from "@/lib/types";

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.APP_PASSCODE;
});

function input() {
  return {
    calories: DEFAULT_GOALS.calories,
    protein_g: DEFAULT_GOALS.protein_g,
    carbs_g: DEFAULT_GOALS.carbs_g,
    fats_g: DEFAULT_GOALS.fats_g,
    cholesterol_mg: DEFAULT_GOALS.cholesterol_mg,
    fibre_g: DEFAULT_GOALS.fibre_g,
  };
}

describe("saveGoals", () => {
  it("rejects a floor above a ceiling", async () => {
    const bad = input();
    bad.calories = { min: 2500, max: 2200 };
    const res = await saveGoals(bad);
    expect(res.ok).toBe(false);
    expect(res.error).toContain("floor");
  });

  it("sanitizes negatives and rounds, then appends", async () => {
    const i = input();
    i.protein_g = { min: -10, max: 0 };
    const res = await saveGoals(i);
    expect(res.ok).toBe(true);
    expect(appendGoals).toHaveBeenCalled();
    const appended = vi.mocked(appendGoals).mock.calls[0][0];
    expect(appended.protein_g.min).toBe(0);
  });

  it("passes the edit gate when locked with the edit role", async () => {
    process.env.APP_PASSCODE = "pw";
    const res = await saveGoals(input());
    expect(res.ok).toBe(true);
  });

  it("rejects view-only sessions when locked", async () => {
    process.env.APP_PASSCODE = "pw";
    vi.mocked(getSessionRole).mockResolvedValueOnce("view");
    const res = await saveGoals(input());
    expect(res.ok).toBe(false);
    expect(res.error).toContain("Edit access");
  });

  it("returns an error when appending fails", async () => {
    vi.mocked(appendGoals).mockRejectedValueOnce(new Error("sheet down"));
    const res = await saveGoals(input());
    expect(res.ok).toBe(false);
    expect(res.error).toBe("sheet down");
  });
});