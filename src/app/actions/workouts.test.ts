import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/sheets", () => ({ appendWorkout: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/auth", () => ({ AUTH_COOKIE: "pt_auth", getSessionRole: vi.fn(async () => "edit") }));
vi.mock("@/lib/queries", () => ({ SHEETS_TAGS: { workouts: "sheets:workouts" } }));

import { logWorkout } from "./workouts";
import { appendWorkout } from "@/lib/sheets";
import { getSessionRole } from "@/lib/auth";

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.APP_PASSCODE;
});

describe("logWorkout", () => {
  it("rejects an unknown workout type", async () => {
    const res = await logWorkout({ type: "Dance" as never, note: "" });
    expect(res.ok).toBe(false);
    expect(res.error).toBe("Unknown workout type.");
  });

  it("appends a valid workout", async () => {
    const res = await logWorkout({ type: "Run", note: "10k easy" });
    expect(res.ok).toBe(true);
    expect(appendWorkout).toHaveBeenCalledWith(
      expect.objectContaining({ type: "Run", note: "10k easy" }),
    );
  });

  it("passes the edit gate when locked with the edit role", async () => {
    process.env.APP_PASSCODE = "pw";
    const res = await logWorkout({ type: "Run" });
    expect(res.ok).toBe(true);
    expect(appendWorkout).toHaveBeenCalled();
  });

  it("rejects view-only sessions when locked", async () => {
    process.env.APP_PASSCODE = "pw";
    vi.mocked(getSessionRole).mockResolvedValueOnce("view");
    const res = await logWorkout({ type: "Run" });
    expect(res.ok).toBe(false);
    expect(res.error).toContain("Edit access");
  });

  it("returns an error when appending fails", async () => {
    vi.mocked(appendWorkout).mockRejectedValueOnce(new Error("sheet down"));
    const res = await logWorkout({ type: "Run" });
    expect(res.ok).toBe(false);
    expect(res.error).toBe("sheet down");
  });
});