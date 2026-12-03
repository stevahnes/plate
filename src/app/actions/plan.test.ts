import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("ai", () => ({ generateObject: vi.fn() }));
vi.mock("@/lib/ai", () => ({
  mealModel: {},
  mealProviderOptions: {},
  isAIConfigured: vi.fn(() => true),
  recordModelUsage: vi.fn().mockResolvedValue(undefined),
  EVIDENCE_GUARDRAIL: "G",
}));
vi.mock("@/lib/sheets", () => ({ saveSettings: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/queries", () => ({
  cachedGoals: vi.fn(async () => ({
    timestamp: "", calories: { min: 1800, max: 2200 }, protein_g: { min: 140, max: 0 },
    carbs_g: { min: 0, max: 250 }, fats_g: { min: 0, max: 70 }, cholesterol_mg: { min: 0, max: 300 },
    fibre_g: { min: 30, max: 0 },
  })),
  cachedSettings: vi.fn(async () => ({ activeFocus: null })),
  cachedWeeklyReviews: vi.fn(async () => []),
  SHEETS_TAGS: { settings: "sheets:settings" },
}));
vi.mock("@/lib/auth", () => ({ AUTH_COOKIE: "pt_auth", getSessionRole: vi.fn(async () => "edit") }));
vi.mock("@/app/actions/goals", () => ({ saveGoals: vi.fn(async () => ({ ok: true })) }));

import { applyPlanChange, discussGoal } from "./plan";
import { generateObject } from "ai";
import { isAIConfigured } from "@/lib/ai";
import { saveSettings } from "@/lib/sheets";

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.APP_PASSCODE;
});

describe("discussGoal", () => {
  it("requires messages", async () => {
    expect((await discussGoal({ messages: [] })).ok).toBe(false);
  });

  it("fails when AI is not configured", async () => {
    vi.mocked(isAIConfigured).mockReturnValueOnce(false);
    expect((await discussGoal({ messages: [{ role: "user", text: "hi" }] })).ok).toBe(false);
  });

  it("returns the coach reply and proposed change", async () => {
    vi.mocked(generateObject).mockResolvedValueOnce({
      object: { reply: "Sure!", proposed_change: { has_change: false, summary: "", focus_metric: null, goals: null } },
      usage: {},
    } as never);
    const res = await discussGoal({ messages: [{ role: "user", text: "hi" }] });
    expect(res.ok).toBe(true);
    expect(res.reply).toBe("Sure!");
  });
});

describe("applyPlanChange", () => {
  it("persists a focus change", async () => {
    const change = {
      has_change: true,
      summary: "Track protein",
      focus_metric: { type: "protein_daily_avg" as const, target: 140, direction: "at_least" as const, unit: "g", label: "Avg protein" },
      goals: null,
    };
    expect((await applyPlanChange(change)).ok).toBe(true);
    expect(saveSettings).toHaveBeenCalledWith({ activeFocus: change.focus_metric });
  });
});