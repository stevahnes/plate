import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("ai", () => ({ generateObject: vi.fn() }));
vi.mock("@/lib/ai", () => ({
  mealModel: {},
  mealProviderOptions: {},
  isAIConfigured: vi.fn(() => true),
  recordModelUsage: vi.fn().mockResolvedValue(undefined),
  EVIDENCE_GUARDRAIL: "G",
}));
vi.mock("@/lib/coach-context", () => ({
  buildCoachContext: vi.fn(async () => ({
    contextText: "ctx",
    remaining: { calories: 100, protein_g: 50 },
    timeOfDay: "evening",
    trigger: null,
  })),
}));
vi.mock("@/lib/auth", () => ({ AUTH_COOKIE: "pt_auth", getSessionRole: vi.fn(async () => "edit") }));

import { getStageCoaching } from "./coach";
import { generateObject } from "ai";
import { isAIConfigured } from "@/lib/ai";
import { getSessionRole } from "@/lib/auth";

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.APP_PASSCODE;
});

const args = {
  tz: "UTC",
  nowIso: "2026-12-03T12:00:00Z",
  trigger: { kind: "meal" as const, eventIso: "2026-12-03T22:00:00Z", mealType: "Dinner" as const },
};

describe("getStageCoaching", () => {
  it("rejects view-only sessions when locked", async () => {
    process.env.APP_PASSCODE = "pw";
    vi.mocked(getSessionRole).mockResolvedValueOnce("view");
    const res = await getStageCoaching(args);
    expect(res.ok).toBe(false);
    expect(res.error).toContain("Edit access");
  });

  it("fails when AI is not configured", async () => {
    vi.mocked(isAIConfigured).mockReturnValueOnce(false);
    const res = await getStageCoaching(args);
    expect(res.ok).toBe(false);
  });

  it("returns coaching for a trigger", async () => {
    vi.mocked(generateObject).mockResolvedValueOnce({
      object: { headline: "Protein's lagging", advice: "Add chicken." },
      usage: {},
    } as never);
    const res = await getStageCoaching(args);
    expect(res.ok).toBe(true);
    expect(res.advice).toBe("Add chicken.");
  });

  it("returns an error when generation fails", async () => {
    vi.mocked(generateObject).mockRejectedValueOnce(new Error("model down"));
    const res = await getStageCoaching(args);
    expect(res.ok).toBe(false);
    expect(res.error).toBe("model down");
  });
});