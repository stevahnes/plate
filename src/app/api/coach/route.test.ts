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

import { POST } from "./route";
import { generateObject } from "ai";
import { isAIConfigured } from "@/lib/ai";
import { getSessionRole } from "@/lib/auth";
import { buildCoachContext } from "@/lib/coach-context";

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.APP_PASSCODE;
});

const req = (body: unknown) => ({ json: async () => body }) as unknown as Request;

describe("POST /api/coach", () => {
  it("403s for view-only sessions when locked", async () => {
    process.env.APP_PASSCODE = "pw";
    vi.mocked(getSessionRole).mockResolvedValueOnce("view");
    expect((await POST(req({}))).status).toBe(403);
  });

  it("503s when AI is not configured", async () => {
    vi.mocked(isAIConfigured).mockReturnValueOnce(false);
    expect((await POST(req({}))).status).toBe(503);
  });

  it("returns a coaching reply", async () => {
    vi.mocked(generateObject).mockResolvedValueOnce({
      object: { headline: "Grab protein", advice: "Eat chicken." },
      usage: {},
    } as never);
    const res = await POST(req({ prompt: "help", hour: 10, localTime: "10:00", tz: "UTC" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.advice).toBe("Eat chicken.");
    expect(body.remaining.calories).toBe(100);
  });

  it("falls back when the request body is malformed", async () => {
    const badReq = { json: async () => { throw new Error("bad json"); } } as unknown as Request;
    vi.mocked(generateObject).mockResolvedValueOnce({
      object: { headline: "H", advice: "A" },
      usage: {},
    } as never);
    expect((await POST(badReq)).status).toBe(200);
  });

  it("500s when the coach pipeline fails", async () => {
    vi.mocked(buildCoachContext).mockRejectedValueOnce(new Error("boom"));
    expect((await POST(req({ prompt: "hi" }))).status).toBe(500);
  });
});