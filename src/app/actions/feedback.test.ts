import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/sheets", () => ({ appendCoachFeedback: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/ai", () => ({ MODEL_ID: "gpt-test" }));
vi.mock("@/lib/auth", () => ({ AUTH_COOKIE: "pt_auth", getSessionRole: vi.fn(async () => "edit") }));

import { logCoachFeedback } from "./feedback";
import { appendCoachFeedback } from "@/lib/sheets";
import { getSessionRole } from "@/lib/auth";

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.APP_PASSCODE;
});

describe("logCoachFeedback", () => {
  it("appends a feedback row", async () => {
    const res = await logCoachFeedback({
      source: "coach",
      rating: "up",
      suggestion: "Eat protein",
      headline: "Protein",
      reason: "",
      context: "hi",
    });
    expect(res.ok).toBe(true);
    expect(appendCoachFeedback).toHaveBeenCalledWith(
      expect.objectContaining({ source: "coach", rating: "up", model: "gpt-test" }),
    );
  });

  it("returns an error when the append fails", async () => {
    vi.mocked(appendCoachFeedback).mockRejectedValueOnce(new Error("sheet down"));
    const res = await logCoachFeedback({ source: "coach", rating: "down", suggestion: "x" });
    expect(res.ok).toBe(false);
  });

  it("passes the edit gate when locked with the edit role", async () => {
    process.env.APP_PASSCODE = "pw";
    const res = await logCoachFeedback({ source: "coach", rating: "up", suggestion: "x" });
    expect(res.ok).toBe(true);
  });

  it("rejects view-only sessions when locked", async () => {
    process.env.APP_PASSCODE = "pw";
    vi.mocked(getSessionRole).mockResolvedValueOnce("view");
    const res = await logCoachFeedback({ source: "coach", rating: "up", suggestion: "x" });
    expect(res.ok).toBe(false);
    expect(res.error).toContain("Edit access");
  });
});