import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/sheets", () => ({
  ensureSheets: vi.fn().mockResolvedValue(undefined),
  appendGoals: vi.fn().mockResolvedValue(undefined),
  appendLog: vi.fn().mockResolvedValue(undefined),
  isSheetsConfigured: vi.fn(() => true),
}));

import { POST } from "./route";
import { appendLog, appendGoals, ensureSheets, isSheetsConfigured } from "@/lib/sheets";

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("POST /api/seed", () => {
  it("403s in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await POST()).status).toBe(403);
  });

  it("503s when Sheets is unconfigured", async () => {
    vi.mocked(isSheetsConfigured).mockReturnValueOnce(false);
    expect((await POST()).status).toBe(503);
  });

  it("seeds goals and meals", async () => {
    const res = await POST();
    expect(res.status).toBe(200);
    expect(ensureSheets).toHaveBeenCalled();
    expect(appendGoals).toHaveBeenCalled();
    expect(vi.mocked(appendLog).mock.calls.length).toBeGreaterThan(0);
  });

  it("500s when the seed fails", async () => {
    vi.mocked(ensureSheets).mockRejectedValueOnce(new Error("boom"));
    expect((await POST()).status).toBe(500);
  });
});