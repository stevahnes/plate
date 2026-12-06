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
  cachedSettings: vi.fn(async () => ({
    activeFocus: null,
    weekSplit: {
      enabled: false,
      weekendBoostPct: 20,
      calorieThresholdPct: 100,
      proteinThresholdPct: 95,
      minLoggedDays: 4,
    },
  })),
  cachedWeeklyReviews: vi.fn(async () => []),
  SHEETS_TAGS: { settings: "sheets:settings" },
}));
vi.mock("@/lib/auth", () => ({ AUTH_COOKIE: "pt_auth", getSessionRole: vi.fn(async () => "edit") }));
vi.mock("@/app/actions/goals", () => ({ saveGoals: vi.fn(async () => ({ ok: true })) }));

import { applyPlanChange, discussGoal } from "./plan";
import { generateObject } from "ai";
import { isAIConfigured } from "@/lib/ai";
import { saveSettings } from "@/lib/sheets";
import { saveGoals } from "@/app/actions/goals";
import { getSessionRole } from "@/lib/auth";
import { cachedSettings } from "@/lib/queries";

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.APP_PASSCODE;
});

const goals = {
  calories: { min: 1800, max: 2200 },
  protein_g: { min: 140, max: 0 },
  carbs_g: { min: 0, max: 250 },
  fats_g: { min: 0, max: 70 },
  cholesterol_mg: { min: 0, max: 300 },
  fibre_g: { min: 30, max: 0 },
};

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

  it("passes the edit gate when locked with the edit role", async () => {
    process.env.APP_PASSCODE = "pw";
    vi.mocked(generateObject).mockResolvedValueOnce({
      object: { reply: "Sure!", proposed_change: { has_change: false, summary: "", focus_metric: null, goals: null } },
      usage: {},
    } as never);
    expect((await discussGoal({ messages: [{ role: "user", text: "hi" }] })).ok).toBe(true);
  });

  it("rejects view-only sessions when locked", async () => {
    process.env.APP_PASSCODE = "pw";
    vi.mocked(getSessionRole).mockResolvedValueOnce("view");
    const res = await discussGoal({ messages: [{ role: "user", text: "hi" }] });
    expect(res.ok).toBe(false);
    expect(res.error).toContain("Edit access");
  });

  it("returns an error when generation fails", async () => {
    vi.mocked(generateObject).mockRejectedValueOnce(new Error("model down"));
    const res = await discussGoal({ messages: [{ role: "user", text: "hi" }] });
    expect(res.ok).toBe(false);
    expect(res.error).toBe("model down");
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

  it("applies a goals change", async () => {
    const change = { has_change: true, summary: "", focus_metric: null, goals };
    expect((await applyPlanChange(change)).ok).toBe(true);
    expect(saveGoals).toHaveBeenCalledWith(goals);
  });

  it("returns an error when the goal change fails to save", async () => {
    vi.mocked(saveGoals).mockResolvedValueOnce({ ok: false, error: "bad goals" } as never);
    const change = { has_change: true, summary: "", focus_metric: null, goals };
    const res = await applyPlanChange(change);
    expect(res.ok).toBe(false);
    expect(res.error).toBe("bad goals");
  });

  it("returns an error when saveSettings throws", async () => {
    vi.mocked(saveSettings).mockRejectedValueOnce(new Error("boom"));
    const change = {
      has_change: true,
      summary: "",
      focus_metric: { type: "protein_daily_avg" as const, target: 140, direction: "at_least" as const, unit: "g", label: "Avg protein" },
      goals: null,
    };
    expect((await applyPlanChange(change)).ok).toBe(false);
  });
});
describe("discussGoal — week plan in the coach's context", () => {
  function reply() {
    return {
      object: {
        reply: "ok",
        proposed_change: { has_change: false, summary: "", focus_metric: null, goals: null },
      },
      usage: {},
    } as never;
  }

  function systemPrompt(): string {
    const call = vi.mocked(generateObject).mock.calls.at(-1)![0] as unknown as {
      messages: { role: string; content: string }[];
    };
    return call.messages.find((m) => m.role === "system")!.content;
  }

  it("states that the split is off", async () => {
    vi.mocked(generateObject).mockResolvedValueOnce(reply());
    await discussGoal({ messages: [{ role: "user", text: "hi" }] });
    expect(systemPrompt()).toContain("Weekday/weekend split is OFF");
  });

  it("describes the live split and points the user at the right page", async () => {
    vi.mocked(cachedSettings).mockResolvedValueOnce({
      activeFocus: null,
      weekSplit: {
        enabled: true,
        weekendBoostPct: 20,
        calorieThresholdPct: 100,
        proteinThresholdPct: 95,
        minLoggedDays: 4,
      },
    } as never);
    vi.mocked(generateObject).mockResolvedValueOnce(reply());
    await discussGoal({ messages: [{ role: "user", text: "hi" }] });

    const prompt = systemPrompt();
    expect(prompt).toContain("Weekday/weekend split is ON (+20% on Sat–Sun");
    expect(prompt).toContain("Mon–Thu calories 1,703–2,081 kcal");
    expect(prompt).toContain("Sat–Sun 2,043–2,497 kcal");
    expect(prompt).toContain("within 100% of its calorie budget and 95% of its protein floor");
    // The chat can change goals and the focus, but not this.
    expect(prompt).toContain("configured on the Goals page, not here");
  });
});
