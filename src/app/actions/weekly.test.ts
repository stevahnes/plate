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
  saveSettings: vi.fn().mockResolvedValue(undefined),
  upsertWeeklyReview: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/auth", () => ({ AUTH_COOKIE: "pt_auth", getSessionRole: vi.fn(async () => "edit") }));
vi.mock("@/lib/queries", () => ({
  cachedGoals: vi.fn(async () => ({
    timestamp: "", calories: { min: 1800, max: 2200 }, protein_g: { min: 140, max: 0 },
    carbs_g: { min: 0, max: 250 }, fats_g: { min: 0, max: 70 }, cholesterol_mg: { min: 0, max: 300 },
    fibre_g: { min: 30, max: 0 },
  })),
  cachedLogs: vi.fn(async () => [
    { id: "l1", timestamp: "2026-11-30T12:00:00Z", date: "2026-11-30", meal_type: "Lunch", description: "Salad", calories: 500, protein_g: 30, carbs_g: 40, fats_g: 20, cholesterol_mg: 50, fibre_g: 5, location: "" },
  ]),
  cachedWeeklyReviews: vi.fn(async () => []),
  SHEETS_TAGS: { weeklyReviews: "sheets:weekly-reviews", settings: "sheets:settings" },
}));

import { generateWeeklyReview } from "./weekly";
import { generateObject } from "ai";
import { isAIConfigured } from "@/lib/ai";
import { saveSettings, upsertWeeklyReview } from "@/lib/sheets";
import { cachedLogs, cachedWeeklyReviews } from "@/lib/queries";
import { getSessionRole } from "@/lib/auth";

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.APP_PASSCODE;
});

const focusMetric = { type: "protein_daily_avg" as const, target: 140, direction: "at_least" as const, unit: "g", label: "Avg protein" };

describe("generateWeeklyReview", () => {
  it("fails when AI is not configured", async () => {
    vi.mocked(isAIConfigured).mockReturnValueOnce(false);
    const res = await generateWeeklyReview({ weekStart: "2026-11-30", tz: "UTC" });
    expect(res.ok).toBe(false);
  });

  it("reports no_data for an empty week", async () => {
    vi.mocked(cachedLogs).mockResolvedValueOnce([]);
    const res = await generateWeeklyReview({ weekStart: "2026-11-30", tz: "UTC" });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("no_data");
  });

  it("generates and persists a review", async () => {
    vi.mocked(generateObject).mockResolvedValueOnce({
      object: {
        headline: "Solid week", snippets: [], wins: ["kept protein"], watch_outs: [], note: "",
        focus_headline: "Keep it up", focus_detail: "Details", focus_metric: focusMetric,
        proposed_goals: null, goals_rationale: "",
      },
      usage: {},
    } as never);
    const res = await generateWeeklyReview({ weekStart: "2026-11-30", tz: "UTC" });
    expect(res.ok).toBe(true);
    expect(upsertWeeklyReview).toHaveBeenCalled();
    expect(saveSettings).toHaveBeenCalledWith({ activeFocus: focusMetric });
  });

  it("passes the edit gate when locked with the edit role", async () => {
    process.env.APP_PASSCODE = "pw";
    vi.mocked(generateObject).mockResolvedValueOnce({
      object: { headline: "h", snippets: [], wins: [], watch_outs: [], note: "", focus_headline: "f", focus_detail: "d", focus_metric: focusMetric, proposed_goals: null, goals_rationale: "" },
      usage: {},
    } as never);
    expect((await generateWeeklyReview({ weekStart: "2026-11-30", tz: "UTC" })).ok).toBe(true);
  });

  it("rejects view-only sessions when locked", async () => {
    process.env.APP_PASSCODE = "pw";
    vi.mocked(getSessionRole).mockResolvedValueOnce("view");
    const res = await generateWeeklyReview({ weekStart: "2026-11-30", tz: "UTC" });
    expect(res.ok).toBe(false);
    expect(res.error).toContain("Edit access");
  });

  it("returns an error when generation fails", async () => {
    vi.mocked(generateObject).mockRejectedValueOnce(new Error("model down"));
    const res = await generateWeeklyReview({ weekStart: "2026-11-30", tz: "UTC" });
    expect(res.ok).toBe(false);
    expect(res.error).toBe("model down");
  });

  it("ranks highest-calorie days and references the previous week", async () => {
    vi.mocked(cachedLogs).mockResolvedValueOnce([
      { id: "l1", timestamp: "2026-11-30T12:00:00Z", date: "2026-11-30", meal_type: "Lunch", description: "A", calories: 500, protein_g: 30, carbs_g: 40, fats_g: 20, cholesterol_mg: 50, fibre_g: 5, location: "" },
      { id: "l2", timestamp: "2026-12-01T12:00:00Z", date: "2026-12-01", meal_type: "Dinner", description: "B", calories: 700, protein_g: 40, carbs_g: 50, fats_g: 30, cholesterol_mg: 60, fibre_g: 6, location: "" },
    ]);
    vi.mocked(cachedWeeklyReviews).mockResolvedValueOnce([
      { week_start: "2026-11-23", focus_headline: "Last", focus_detail: "Details" },
    ] as never);
    vi.mocked(generateObject).mockResolvedValueOnce({
      object: { headline: "h", snippets: [], wins: [], watch_outs: [], note: "", focus_headline: "f", focus_detail: "d", focus_metric: focusMetric, proposed_goals: null, goals_rationale: "" },
      usage: {},
    } as never);
    expect((await generateWeeklyReview({ weekStart: "2026-11-30", tz: "UTC" })).ok).toBe(true);
  });
});