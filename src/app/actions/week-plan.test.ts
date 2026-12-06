import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/sheets", () => ({ saveSettings: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/auth", () => ({ AUTH_COOKIE: "pt_auth", getSessionRole: vi.fn(async () => "edit") }));
vi.mock("@/lib/queries", () => ({
  SHEETS_TAGS: { settings: "sheets:settings" },
}));

import { saveWeekSplit } from "./week-plan";
import { saveSettings } from "@/lib/sheets";
import { getSessionRole } from "@/lib/auth";
import { revalidatePath, updateTag } from "next/cache";
import { DEFAULT_WEEK_SPLIT, type WeekSplitPolicy } from "@/lib/types";

const ON: WeekSplitPolicy = { ...DEFAULT_WEEK_SPLIT, enabled: true };

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.APP_PASSCODE;
});

describe("saveWeekSplit", () => {
  it("saves the policy and busts the settings tag plus every day view", async () => {
    const res = await saveWeekSplit(ON);
    expect(res.ok).toBe(true);
    expect(res.policy).toEqual(ON);
    expect(saveSettings).toHaveBeenCalledWith({ weekSplit: ON });
    expect(updateTag).toHaveBeenCalledWith("sheets:settings");
    for (const path of ["/", "/goals", "/log", "/trends"]) {
      expect(revalidatePath).toHaveBeenCalledWith(path);
    }
  });

  it("merges — it never touches the weekly focus stored alongside", async () => {
    await saveWeekSplit(ON);
    expect(vi.mocked(saveSettings).mock.calls[0][0]).not.toHaveProperty("activeFocus");
  });

  it("clamps an out-of-range payload before writing, and reports what it stored", async () => {
    const res = await saveWeekSplit({
      enabled: true,
      weekendBoostPct: 5000,
      calorieThresholdPct: 0,
      proteinThresholdPct: 95,
      minLoggedDays: -3,
    });
    expect(res.ok).toBe(true);
    expect(res.policy).toEqual({
      enabled: true,
      weekendBoostPct: 100,
      calorieThresholdPct: 50,
      proteinThresholdPct: 95,
      minLoggedDays: 0,
    });
    expect(saveSettings).toHaveBeenCalledWith({ weekSplit: res.policy });
  });

  it("requires the edit role when a passcode is configured", async () => {
    process.env.APP_PASSCODE = "pw";
    vi.mocked(getSessionRole).mockResolvedValueOnce("view");
    const res = await saveWeekSplit(ON);
    expect(res.ok).toBe(false);
    expect(res.error).toContain("Edit access required");
    expect(saveSettings).not.toHaveBeenCalled();
  });

  it("passes the edit gate when unlocked with the edit role", async () => {
    process.env.APP_PASSCODE = "pw";
    vi.mocked(getSessionRole).mockResolvedValueOnce("edit");
    expect((await saveWeekSplit(ON)).ok).toBe(true);
    expect(saveSettings).toHaveBeenCalled();
  });

  it("reports a write failure instead of throwing", async () => {
    vi.mocked(saveSettings).mockRejectedValueOnce(new Error("sheet down"));
    const res = await saveWeekSplit(ON);
    expect(res.ok).toBe(false);
    expect(res.error).toBe("sheet down");
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("falls back to a generic message for a non-Error rejection", async () => {
    vi.mocked(saveSettings).mockRejectedValueOnce("nope");
    const res = await saveWeekSplit(ON);
    expect(res.ok).toBe(false);
    expect(res.error).toBe("Failed to save the week plan.");
  });
});
