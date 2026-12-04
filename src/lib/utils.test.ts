import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clamp,
  cn,
  dateKeyFromTimestamp,
  dateKeyInZone,
  formatLocalTime,
  formatNumber,
  hourInZone,
  mealTypeForHour,
  safeInternalPath,
  toDateKey,
  toDateTimeLocalValue,
} from "./utils";

describe("cn", () => {
  it("joins truthy classes and drops falsy ones", () => {
    expect(cn("a", false, "b", undefined, null, "")).toBe("a b");
  });

  it("resolves tailwind conflicts via twMerge", () => {
    expect(cn("p-1", "p-2")).toBe("p-2");
  });
});

describe("formatNumber", () => {
  it("formats with grouping separators", () => {
    expect(formatNumber(1234)).toBe("1,234");
  });

  it("returns 0 for non-finite values", () => {
    expect(formatNumber(NaN)).toBe("0");
    expect(formatNumber(Infinity)).toBe("0");
  });

  it("honors max fraction digits", () => {
    expect(formatNumber(1.239, 2)).toBe("1.24");
  });
});

describe("clamp", () => {
  it("clamps into the inclusive range", () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
  });
});

describe("toDateKey / toDateTimeLocalValue", () => {
  it("formats local YYYY-MM-DD", () => {
    expect(toDateKey(new Date(2026, 11, 3))).toBe("2026-12-03");
  });

  it("formats datetime-local value", () => {
    expect(toDateTimeLocalValue(new Date(2026, 11, 3, 9, 5))).toBe("2026-12-03T09:05");
  });
});

describe("dateKeyFromTimestamp", () => {
  it("falls back for unparseable timestamps", () => {
    expect(dateKeyFromTimestamp("not-a-date", "fallback")).toBe("fallback");
  });

  it("matches toDateKey for a valid timestamp (same local zone)", () => {
    const iso = new Date(2026, 5, 15, 12, 0).toISOString();
    expect(dateKeyFromTimestamp(iso)).toBe(toDateKey(new Date(iso)));
  });
});

describe("formatLocalTime", () => {
  it("returns empty for unparseable timestamps", () => {
    expect(formatLocalTime("nope")).toBe("");
  });

  it("returns a non-empty clock string for a valid timestamp", () => {
    expect(formatLocalTime(new Date().toISOString()).length).toBeGreaterThan(0);
  });
});

describe("dateKeyInZone", () => {
  it("formats in UTC", () => {
    expect(dateKeyInZone(new Date("2026-12-03T00:00:00Z"), "UTC")).toBe("2026-12-03");
  });

  it("shifts across the date line for a western zone", () => {
    // 00:00 UTC is 19:00 the prior day in New York.
    expect(dateKeyInZone(new Date("2026-12-03T00:00:00Z"), "America/New_York")).toBe("2026-12-02");
  });
});

describe("hourInZone", () => {
  it("returns the local hour in a zone", () => {
    expect(hourInZone(new Date("2026-12-03T00:00:00Z"), "UTC")).toBe(0);
    expect(hourInZone(new Date("2026-12-03T00:00:00Z"), "America/New_York")).toBe(19);
  });
});

describe("safeInternalPath", () => {
  it("allows rooted internal paths", () => {
    expect(safeInternalPath("/log", "/")).toBe("/log");
  });

  it("falls back when missing or external", () => {
    expect(safeInternalPath(undefined, "/")).toBe("/");
    expect(safeInternalPath("https://evil.com", "/")).toBe("/");
    expect(safeInternalPath("not-rooted", "/")).toBe("/");
  });

  it("rejects protocol-relative escapes", () => {
    expect(safeInternalPath("//evil.com", "/")).toBe("/");
    expect(safeInternalPath("/\\evil.com", "/")).toBe("/");
  });
});

describe("mealTypeForHour", () => {
  it.each([
    [6, "Breakfast"],
    [12, "Lunch"],
    [18, "Dinner"],
    [15, "Snack"],
    [3, "Snack"],
    [22, "Snack"],
  ])("hour %i -> %s", (hour, expected) => {
    expect(mealTypeForHour(hour as number)).toBe(expected);
  });
});

describe("hourInZone / dateKeyInZone defensive fallbacks", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("normalizes the ICU hour '24' to 0", () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "formatToParts").mockReturnValue([
      { type: "hour", value: "24" },
    ]);
    expect(hourInZone(new Date(), "UTC")).toBe(0);
  });

  it("returns 0 for a missing hour part", () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "formatToParts").mockReturnValue([]);
    expect(hourInZone(new Date(), "UTC")).toBe(0);
  });

  it("returns 0 for a non-numeric hour", () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "formatToParts").mockReturnValue([
      { type: "hour", value: "x" },
    ]);
    expect(hourInZone(new Date(), "UTC")).toBe(0);
  });

  it("falls back to empty parts in dateKeyInZone", () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "formatToParts").mockReturnValue([]);
    expect(dateKeyInZone(new Date(), "UTC")).toBe("--");
  });
});