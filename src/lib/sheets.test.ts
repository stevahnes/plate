import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_WEEK_SPLIT, type MealLog } from "./types";

// A stable fake Sheets client that `googleapis.google.sheets()` returns.
const mockSheets = {
  spreadsheets: {
    get: vi.fn(),
    values: {
      get: vi.fn(),
      append: vi.fn(),
      update: vi.fn(),
    },
    batchUpdate: vi.fn(),
  },
};

vi.mock("googleapis", () => ({
  google: {
    auth: { JWT: vi.fn() },
    sheets: vi.fn(() => mockSheets),
  },
  sheets_v4: {},
}));

function setEnv() {
  process.env.GOOGLE_SHEET_ID = "sheet-123";
  process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "svc@example.com";
  process.env.GOOGLE_PRIVATE_KEY = "-----BEGIN PRIVATE KEY-----\nkey\n-----END PRIVATE KEY-----\n";
}

const missingRange = { response: { data: { error: { message: "Unable to parse range" } } } };

beforeEach(() => {
  setEnv();
  vi.resetModules(); // fresh module-level tab flags + cached client each test
});

const load = () => import("./sheets");

function logRow(overrides: (string | number)[] = []): (string | number)[] {
  return [
    "id1",
    "2026-12-03T12:00:00Z",
    "2026-12-03",
    "Lunch",
    "Chicken salad",
    "500",
    "30",
    "40",
    "20",
    "50",
    "Cafe",
    "5",
    ...overrides,
  ];
}

describe("isSheetsConfigured", () => {
  it("detects a full env config", async () => {
    const s = await load();
    expect(s.isSheetsConfigured()).toBe(true);
    delete process.env.GOOGLE_SHEET_ID;
    expect(s.isSheetsConfigured()).toBe(false);
  });
});

describe("getLogs", () => {
  it("returns [] when the tab does not exist yet", async () => {
    mockSheets.spreadsheets.values.get.mockRejectedValue(missingRange);
    const s = await load();
    await expect(s.getLogs()).resolves.toEqual([]);
  });

  it("parses rows with numeric coercion and missing fibre column", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: { values: [logRow(), ["id2", "2026-12-03T13:00:00Z", "2026-12-03", "Snack", "Apple", 90, 0, 22, 0, 0, ""]] },
    });
    const s = await load();
    const logs = await s.getLogs();
    expect(logs).toHaveLength(2);
    expect(logs[0]).toMatchObject({ id: "id1", meal_type: "Lunch", calories: 500, location: "Cafe", fibre_g: 5 });
    expect(logs[1].fibre_g).toBe(0); // appended column absent
  });
});

describe("getSavedFoods", () => {
  it("parses saved-food rows", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: {
        values: [
          ["f1", "Rice", "Lunch", "Home", "g", "100", "130", "2", "28", "0", "0", "3", "", "2026-01-01", "1"],
        ],
      },
    });
    const s = await load();
    const foods = await s.getSavedFoods();
    expect(foods[0]).toMatchObject({ id: "f1", name: "Rice", serving_size: 100, calories: 130, fibre_g: 1 });
  });
});

describe("getActiveGoals", () => {
  it("falls back to defaults on an empty tab", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    const s = await load();
    const goals = await s.getActiveGoals();
    expect(goals.protein_g.min).toBe(140);
  });

  it("parses the current floor/ceiling schema (most recent wins)", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: {
        values: [
          ["timestamp", "calories_min", "calories_max", "protein_g_min", "protein_g_max", "carbs_g_min", "carbs_g_max", "fats_g_min", "fats_g_max", "cholesterol_mg_min", "cholesterol_mg_max", "fibre_g_min", "fibre_g_max"],
          ["2026-01-01", 1800, 2200, 140, 0, 0, 250, 0, 70, 0, 300, 30, 0],
          ["2026-01-02", 1900, 2300, 150, 0, 0, 250, 0, 70, 0, 300, 30, 0],
        ],
      },
    });
    const s = await load();
    const goals = await s.getActiveGoals();
    expect(goals.calories.min).toBe(1900); // latest row
    expect(goals.protein_g.min).toBe(150);
  });

  it("migrates a legacy target_* schema", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: {
        values: [
          ["timestamp", "target_calories", "target_protein_g", "target_carbs_g", "target_fats_g", "target_cholesterol_mg", "target_fibre_g"],
          ["2026-01-01", 2000, 150, 250, 70, 300, 30],
        ],
      },
    });
    const s = await load();
    const goals = await s.getActiveGoals();
    expect(goals.protein_g.min).toBe(150); // floor macro → min
    expect(goals.fats_g.max).toBe(70); // ceiling macro → max
  });
});

describe("appendLog", () => {
  it("creates the tab when missing, then appends", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({ data: { sheets: [] } });
    mockSheets.spreadsheets.batchUpdate.mockResolvedValue({
      data: { replies: [{ addSheet: { properties: { sheetId: 42 } } }] },
    });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    mockSheets.spreadsheets.values.append.mockResolvedValue({ data: {} });

    const s = await load();
    const log: MealLog = {
      id: "id1", timestamp: "2026-12-03T12:00:00Z", date: "2026-12-03", meal_type: "Lunch",
      description: "Chicken salad", calories: 500, protein_g: 30, carbs_g: 40, fats_g: 20,
      cholesterol_mg: 50, location: "Cafe", fibre_g: 5,
    };
    await s.appendLog(log);

    expect(mockSheets.spreadsheets.batchUpdate).toHaveBeenCalled();
    expect(mockSheets.spreadsheets.values.append).toHaveBeenCalledWith(
      expect.objectContaining({ range: "Logs!A:L" }),
    );
  });
});

describe("deleteLog", () => {
  it("removes the matching row", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({
      data: { sheets: [{ properties: { title: "Logs", sheetId: 42 } }] },
    });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [[], ["id1"]] } });
    mockSheets.spreadsheets.batchUpdate.mockResolvedValue({ data: {} });

    const s = await load();
    const result = await s.deleteLog("id1");
    expect(result).toBe(true);
    expect(mockSheets.spreadsheets.batchUpdate).toHaveBeenCalled();
  });

  it("returns false when not found", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({
      data: { sheets: [{ properties: { title: "Logs", sheetId: 42 } }] },
    });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [["other"]] } });
    const s = await load();
    expect(await s.deleteLog("id1")).toBe(false);
  });
});

describe("saveSettings", () => {
  it("merges the given field over what is stored", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({
      data: { sheets: [{ properties: { title: "Settings", sheetId: 1 } }] },
    });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    mockSheets.spreadsheets.values.update.mockResolvedValue({ data: {} });

    const s = await load();
    await s.saveSettings({ activeFocus: null });
    expect(mockSheets.spreadsheets.values.update).toHaveBeenCalled();
  });
});

describe("Settings — week split policy column", () => {
  it("parses a stored policy out of the third column", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: {
        values: [
          [
            "2026-12-07",
            "null",
            '{"enabled":true,"weekendBoostPct":25,"calorieThresholdPct":100,"proteinThresholdPct":90,"minLoggedDays":4}',
          ],
        ],
      },
    });
    const s = await load();
    const settings = await s.getSettings();
    expect(settings.weekSplit).toEqual({
      enabled: true,
      weekendBoostPct: 25,
      calorieThresholdPct: 100,
      proteinThresholdPct: 90,
      minLoggedDays: 4,
    });
  });

  // The legacy two-column row: the policy cell simply isn't there.
  it("defaults the policy for a row written before the column existed", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: { values: [["2026-12-07", "null"]] },
    });
    const s = await load();
    expect((await s.getSettings()).weekSplit).toEqual(DEFAULT_WEEK_SPLIT);
  });

  it("clamps a hand-edited policy cell on read", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: {
        values: [["2026-12-07", "null", '{"enabled":true,"weekendBoostPct":9000}']],
      },
    });
    const s = await load();
    const split = (await s.getSettings()).weekSplit;
    expect(split.weekendBoostPct).toBe(100);
    expect(split.minLoggedDays).toBe(DEFAULT_WEEK_SPLIT.minLoggedDays);
  });

  it("writes the policy as the third column and leaves the focus alone", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({
      data: { sheets: [{ properties: { title: "Settings", sheetId: 1 } }] },
    });
    const focus = { type: "none", target: 0, direction: "around", unit: "", label: "" };
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: { values: [["2026-12-01", JSON.stringify(focus)]] },
    });
    mockSheets.spreadsheets.values.update.mockResolvedValue({ data: {} });

    const s = await load();
    await s.saveSettings({ weekSplit: { ...DEFAULT_WEEK_SPLIT, enabled: true } });

    const write = mockSheets.spreadsheets.values.update.mock.calls.find(
      (c: unknown[]) => (c[0] as { range?: string } | undefined)?.range === "Settings!A2:C2",
    );
    expect(write).toBeTruthy();
    const row = (write as [{ requestBody: { values: string[][] } }])[0].requestBody.values[0];
    expect(JSON.parse(row[1])).toEqual(focus); // focus preserved
    expect(JSON.parse(row[2]).enabled).toBe(true); // policy written
  });
});

describe("getWeeklyReviews", () => {
  it("returns [] on a missing tab", async () => {
    mockSheets.spreadsheets.values.get.mockRejectedValue(missingRange);
    const s = await load();
    await expect(s.getWeeklyReviews()).resolves.toEqual([]);
  });

  it("parses a review row with safe JSON fallbacks", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: {
        values: [
          ["rev1", "2026-11-30", "2026-12-01", "gpt", "Great week", "body", "focus", "detail", "not-json", "{bad json", "null", "", "null", "not json"],
        ],
      },
    });
    const s = await load();
    const reviews = await s.getWeeklyReviews();
    expect(reviews).toHaveLength(1);
    expect(reviews[0].id).toBe("rev1");
    expect(reviews[0].snippets).toEqual([]);
  });
});

describe("appendWorkout / appendUsage / appendCoachFeedback", () => {
  it("appends a workout row", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({
      data: { sheets: [{ properties: { title: "Workouts", sheetId: 2 } }] },
    });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    mockSheets.spreadsheets.values.append.mockResolvedValue({ data: {} });

    const s = await load();
    await s.appendWorkout({ id: "w1", timestamp: "2026-12-03T12:00:00Z", date: "2026-12-03", type: "Run", note: "" });
    expect(mockSheets.spreadsheets.values.append).toHaveBeenCalledWith(
      expect.objectContaining({ range: "Workouts!A:E" }),
    );
  });
});

describe("getWorkouts", () => {
  it("returns [] on a missing tab and parses rows otherwise", async () => {
    mockSheets.spreadsheets.values.get.mockRejectedValueOnce(missingRange);
    const s = await load();
    await expect(s.getWorkouts()).resolves.toEqual([]);

    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: { values: [["w1", "2026-12-03T12:00:00Z", "2026-12-03", "Run", "10k easy"]] },
    });
    const workouts = await s.getWorkouts();
    expect(workouts[0]).toMatchObject({ id: "w1", type: "Run", note: "10k easy" });
  });
});

describe("appendGoals", () => {
  it("appends a goals row after ensuring the schema", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: { values: [["timestamp", "calories_min", "calories_max", "protein_g_min", "protein_g_max", "carbs_g_min", "carbs_g_max", "fats_g_min", "fats_g_max", "cholesterol_mg_min", "cholesterol_mg_max", "fibre_g_min", "fibre_g_max"]] },
    });
    mockSheets.spreadsheets.values.append.mockResolvedValue({ data: {} });
    const s = await load();
    await s.appendGoals({
      timestamp: "2026-12-03", calories: { min: 1800, max: 2200 }, protein_g: { min: 140, max: 0 },
      carbs_g: { min: 0, max: 250 }, fats_g: { min: 0, max: 70 }, cholesterol_mg: { min: 0, max: 300 }, fibre_g: { min: 30, max: 0 },
    });
    expect(mockSheets.spreadsheets.values.append).toHaveBeenCalledWith(
      expect.objectContaining({ range: "Goals!A:Z" }),
    );
  });
});

describe("appendUsage / appendCoachFeedback / appendSavedFood", () => {
  it("appends a usage row", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({
      data: { sheets: [{ properties: { title: "Usage", sheetId: 9 } }] },
    });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    mockSheets.spreadsheets.values.append.mockResolvedValue({ data: {} });
    const s = await load();
    await s.appendUsage({ timestamp: "t", date: "d", action: "coach", model: "m", reasoning_effort: "low", images: 0, input_tokens: 1, cached_input_tokens: 0, output_tokens: 1, reasoning_tokens: 0, total_tokens: 2, cost_usd: 0 });
    expect(mockSheets.spreadsheets.values.append).toHaveBeenCalledWith(
      expect.objectContaining({ range: "Usage!A:L" }),
    );
  });

  it("appends a coach-feedback row", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({
      data: { sheets: [{ properties: { title: "CoachFeedback", sheetId: 10 } }] },
    });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    mockSheets.spreadsheets.values.append.mockResolvedValue({ data: {} });
    const s = await load();
    await s.appendCoachFeedback({ id: "f1", timestamp: "t", date: "d", source: "coach", model: "m", rating: "up", reason: "", headline: "h", suggestion: "s", context: "c" });
    expect(mockSheets.spreadsheets.values.append).toHaveBeenCalledWith(
      expect.objectContaining({ range: "CoachFeedback!A:J" }),
    );
  });

  it("appends a saved food row", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({
      data: { sheets: [{ properties: { title: "SavedFoods", sheetId: 3 } }] },
    });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    mockSheets.spreadsheets.values.append.mockResolvedValue({ data: {} });
    const s = await load();
    await s.appendSavedFood({ id: "f1", name: "Rice", meal_type: "Lunch", location: "", serving_unit: "g", serving_size: 100, calories: 130, protein_g: 2, carbs_g: 28, fats_g: 0, cholesterol_mg: 0, fibre_g: 1, usage_count: 0, last_used_at: "", created_at: "" });
    expect(mockSheets.spreadsheets.values.append).toHaveBeenCalledWith(
      expect.objectContaining({ range: "SavedFoods!A:O" }),
    );
  });
});

describe("getSettings / saveSettings merge", () => {
  it("returns null activeFocus on a missing tab and parses a row", async () => {
    mockSheets.spreadsheets.values.get.mockRejectedValueOnce(missingRange);
    const s = await load();
    await expect(s.getSettings()).resolves.toEqual({
      activeFocus: null,
      weekSplit: DEFAULT_WEEK_SPLIT,
    });

    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: { values: [["2026-12-03", '{"type":"none","target":0,"direction":"around","unit":"","label":""}']] },
    });
    const settings = await s.getSettings();
    expect(settings.activeFocus?.type).toBe("none");
  });
});

describe("touchSavedFoodUsage / deleteSavedFood", () => {
  it("bumps usage for a found food", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: { values: [["f1", "Rice", "Lunch", "", "g", "100", "130", "2", "28", "0", "0", "3"]] },
    });
    mockSheets.spreadsheets.values.update.mockResolvedValue({ data: {} });
    const s = await load();
    await s.touchSavedFoodUsage("f1");
    expect(mockSheets.spreadsheets.values.update).toHaveBeenCalled();
  });

  it("deletes a saved food by id", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({
      data: { sheets: [{ properties: { title: "SavedFoods", sheetId: 3 } }] },
    });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [["f1"]] } });
    mockSheets.spreadsheets.batchUpdate.mockResolvedValue({ data: {} });
    const s = await load();
    expect(await s.deleteSavedFood("f1")).toBe(true);
    expect(mockSheets.spreadsheets.batchUpdate).toHaveBeenCalled();
  });
});

describe("upsertWeeklyReview / getWeeklyReview", () => {
  it("inserts a new review and finds it by week", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({
      data: { sheets: [{ properties: { title: "WeeklyReviews", sheetId: 4 } }] },
    });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    mockSheets.spreadsheets.values.append.mockResolvedValue({ data: {} });
    const s = await load();
    const review = makeReview("2026-11-30");
    await s.upsertWeeklyReview(review);
    expect(mockSheets.spreadsheets.values.append).toHaveBeenCalledWith(
      expect.objectContaining({ range: "WeeklyReviews!A:N" }),
    );
  });

  it("updates an existing review in place instead of appending", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({
      data: { sheets: [{ properties: { title: "WeeklyReviews", sheetId: 4 } }] },
    });
    mockSheets.spreadsheets.values.get
      .mockResolvedValueOnce({ data: { values: [Array(14).fill("hdr")] } }) // ensureHeader read (row 1)
      .mockResolvedValueOnce({ data: { values: [["old-id", "2026-11-30"]] } }); // A2:B read
    mockSheets.spreadsheets.values.update.mockResolvedValue({ data: {} });
    const s = await load();
    await s.upsertWeeklyReview(makeReview("2026-11-30"));
    expect(mockSheets.spreadsheets.values.update).toHaveBeenCalledWith(
      expect.objectContaining({ range: "WeeklyReviews!A2:N2" }),
    );
    expect(mockSheets.spreadsheets.values.append).not.toHaveBeenCalled();
  });

  it("finds a review by week_start or returns null", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: { values: [reviewValues("2026-11-30", "r1")] },
    });
    const s = await load();
    expect((await s.getWeeklyReview("2026-11-30"))?.id).toBe("r1");
    expect(await s.getWeeklyReview("2026-12-07")).toBeNull();
  });

  it("sorts reviews newest week first", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: {
        values: [reviewValues("2026-11-23", "r1"), reviewValues("2026-12-07", "r2")],
      },
    });
    const s = await load();
    const reviews = await s.getWeeklyReviews();
    expect(reviews[0].week_start).toBe("2026-12-07");
    expect(reviews[1].week_start).toBe("2026-11-23");
  });

  it("falls back when week-review JSON cells are non-strings or blank", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: {
        values: [["rev1", "2026-11-30", "", "gpt", "h", "b", "f", "d", 123, "", "null", "", "null", "[]"]],
      },
    });
    const s = await load();
    const reviews = await s.getWeeklyReviews();
    expect(reviews[0].snippets).toEqual([]);
    expect(reviews[0].focus_metric).toMatchObject({ type: "none" });
  });
});

describe("ensureSheets", () => {
  it("creates every missing tab and header on a blank sheet", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({ data: { sheets: [] } });
    mockSheets.spreadsheets.batchUpdate.mockResolvedValue({ data: {} });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    mockSheets.spreadsheets.values.update.mockResolvedValue({ data: {} });

    const s = await load();
    await s.ensureSheets();

    const requests = ["Logs", "Goals", "Usage", "SavedFoods", "WeeklyReviews", "Settings", "Workouts", "CoachFeedback"];
    expect(mockSheets.spreadsheets.batchUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        requestBody: {
          requests: expect.arrayContaining(
            requests.map((t) => expect.objectContaining({ addSheet: { properties: { title: t } } })),
          ),
        },
      }),
    );
    // 7 header writes + 1 goals-schema header write.
    expect(mockSheets.spreadsheets.values.update).toHaveBeenCalledTimes(8);
  });

  it("skips addSheet and rewrites nothing when all tabs exist", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({
      data: {
        sheets: [
          "Logs", "Goals", "Usage", "SavedFoods", "WeeklyReviews", "Settings", "Workouts", "CoachFeedback",
        ].map((title) => ({ properties: { title } })),
      },
    });
    const fullHeader = Array(30).fill("x");
    fullHeader[4] = "fibre_g_min";
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [fullHeader] } });
    mockSheets.spreadsheets.values.update.mockResolvedValue({ data: {} });

    const s = await load();
    await s.ensureSheets();

    expect(mockSheets.spreadsheets.batchUpdate).not.toHaveBeenCalled();
    expect(mockSheets.spreadsheets.values.update).not.toHaveBeenCalled();
  });
});

describe("reader error handling", () => {
  it("re-throws non-missing-range errors from every reader", async () => {
    mockSheets.spreadsheets.values.get.mockRejectedValue(new Error("boom"));
    const s = await load();
    await expect(s.getLogs()).rejects.toThrow("boom");
    await expect(s.getWorkouts()).rejects.toThrow("boom");
    await expect(s.getSavedFoods()).rejects.toThrow("boom");
    await expect(s.getWeeklyReviews()).rejects.toThrow("boom");
    await expect(s.getSettings()).rejects.toThrow("boom");
  });

  it("treats a missing SavedFoods tab as empty", async () => {
    mockSheets.spreadsheets.values.get.mockRejectedValue(missingRange);
    const s = await load();
    await expect(s.getSavedFoods()).resolves.toEqual([]);
  });
});

describe("unconfigured fast paths", () => {
  it("short-circuits readers and writes when Sheets is not configured", async () => {
    delete process.env.GOOGLE_PRIVATE_KEY;
    const s = await load();

    expect(s.isSheetsConfigured()).toBe(false);
    expect(await s.getLogs()).toEqual([]);
    expect(await s.getWorkouts()).toEqual([]);
    expect(await s.getSavedFoods()).toEqual([]);
    expect((await s.getActiveGoals()).protein_g.min).toBe(140); // DEFAULT_GOALS
    expect(await s.getWeeklyReviews()).toEqual([]);
    expect(await s.getSettings()).toEqual({
      activeFocus: null,
      weekSplit: DEFAULT_WEEK_SPLIT,
    });

    await s.appendUsage({
      timestamp: "t", date: "d", action: "coach", model: "m", reasoning_effort: "low",
      images: 0, input_tokens: 1, cached_input_tokens: 0, output_tokens: 1, reasoning_tokens: 0,
      total_tokens: 2, cost_usd: 0,
    });
    expect(mockSheets.spreadsheets.values.append).not.toHaveBeenCalled();
  });
});

describe("cached tabs and create-on-first-write", () => {
  it("reuses the cached Logs tab across calls", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({
      data: { sheets: [{ properties: { title: "Logs", sheetId: 1 } }] },
    });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    mockSheets.spreadsheets.values.append.mockResolvedValue({ data: {} });
    const s = await load();
    await s.appendLog(logRow() as unknown as never);
    await s.appendLog(logRow() as unknown as never);
    expect(mockSheets.spreadsheets.get).toHaveBeenCalledTimes(1); // metadata read once
    expect(mockSheets.spreadsheets.values.append).toHaveBeenCalledTimes(2);
  });

  it("creates the Workouts tab when missing, then caches it", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({ data: { sheets: [] } });
    mockSheets.spreadsheets.batchUpdate.mockResolvedValue({ data: { replies: [{ addSheet: { properties: { sheetId: 2 } } }] } });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    mockSheets.spreadsheets.values.append.mockResolvedValue({ data: {} });
    const s = await load();
    const workout = { id: "w1", timestamp: "t", date: "d", type: "Run", note: "" } as const;
    await s.appendWorkout(workout);
    await s.appendWorkout(workout);
    expect(mockSheets.spreadsheets.batchUpdate).toHaveBeenCalledTimes(1);
    expect(mockSheets.spreadsheets.get).toHaveBeenCalledTimes(1);
    expect(mockSheets.spreadsheets.values.append).toHaveBeenCalledTimes(2);
  });

  it("creates the CoachFeedback tab when missing, then caches it", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({ data: { sheets: [] } });
    mockSheets.spreadsheets.batchUpdate.mockResolvedValue({ data: {} });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    mockSheets.spreadsheets.values.append.mockResolvedValue({ data: {} });
    const s = await load();
    const fb = { id: "f1", timestamp: "t", date: "d", source: "coach", model: "m", rating: "up", reason: "", headline: "h", suggestion: "s", context: "c" } as const;
    await s.appendCoachFeedback(fb);
    await s.appendCoachFeedback(fb);
    expect(mockSheets.spreadsheets.batchUpdate).toHaveBeenCalledTimes(1);
    expect(mockSheets.spreadsheets.get).toHaveBeenCalledTimes(1);
    expect(mockSheets.spreadsheets.values.append).toHaveBeenCalledTimes(2);
  });

  it("creates the SavedFoods tab when missing and derives its sheetId", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({ data: { sheets: [] } });
    mockSheets.spreadsheets.batchUpdate.mockResolvedValue({ data: { replies: [{ addSheet: { properties: { sheetId: 3 } } }] } });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    mockSheets.spreadsheets.values.append.mockResolvedValue({ data: {} });
    const s = await load();
    const food = { id: "f1", name: "Rice", meal_type: "Lunch", location: "", serving_unit: "g", serving_size: 100, calories: 130, protein_g: 2, carbs_g: 28, fats_g: 0, cholesterol_mg: 0, fibre_g: 1, usage_count: 0, last_used_at: "", created_at: "" } as const;
    await s.appendSavedFood(food);
    await s.appendSavedFood(food);
    expect(mockSheets.spreadsheets.batchUpdate).toHaveBeenCalledTimes(1);
    expect(mockSheets.spreadsheets.get).toHaveBeenCalledTimes(1);
    expect(mockSheets.spreadsheets.values.append).toHaveBeenCalledTimes(2);
  });

  it("creates the Usage tab when missing, then caches it", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({ data: { sheets: [] } });
    mockSheets.spreadsheets.batchUpdate.mockResolvedValue({ data: {} });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    mockSheets.spreadsheets.values.append.mockResolvedValue({ data: {} });
    const s = await load();
    const usage = { timestamp: "t", date: "d", action: "coach", model: "m", reasoning_effort: "low", images: 0, input_tokens: 1, cached_input_tokens: 0, output_tokens: 1, reasoning_tokens: 0, total_tokens: 2, cost_usd: 0 } as const;
    await s.appendUsage(usage);
    await s.appendUsage(usage);
    expect(mockSheets.spreadsheets.batchUpdate).toHaveBeenCalledTimes(1);
    expect(mockSheets.spreadsheets.get).toHaveBeenCalledTimes(1);
    expect(mockSheets.spreadsheets.values.append).toHaveBeenCalledTimes(2);
  });

  it("creates the WeeklyReviews tab when missing, then caches it", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({ data: { sheets: [] } });
    mockSheets.spreadsheets.batchUpdate.mockResolvedValue({ data: {} });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    mockSheets.spreadsheets.values.append.mockResolvedValue({ data: {} });
    const s = await load();
    await s.upsertWeeklyReview(makeReview("2026-11-30"));
    await s.upsertWeeklyReview(makeReview("2026-12-07"));
    expect(mockSheets.spreadsheets.batchUpdate).toHaveBeenCalledTimes(1);
    expect(mockSheets.spreadsheets.get).toHaveBeenCalledTimes(1);
    expect(mockSheets.spreadsheets.values.append).toHaveBeenCalledTimes(2);
  });

  it("creates the Settings tab when missing", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({ data: { sheets: [] } });
    mockSheets.spreadsheets.batchUpdate.mockResolvedValue({ data: { replies: [{ addSheet: { properties: { sheetId: 5 } } }] } });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    mockSheets.spreadsheets.values.update.mockResolvedValue({ data: {} });
    const s = await load();
    await s.saveSettings({ activeFocus: null });
    expect(mockSheets.spreadsheets.batchUpdate).toHaveBeenCalled();
  });
});

describe("delete guards", () => {
  it("deleteLog returns false when the Logs tab has no sheetId", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({
      data: { sheets: [{ properties: { title: "Logs" } }] },
    });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [["id1"]] } });
    const s = await load();
    expect(await s.deleteLog("id1")).toBe(false);
    expect(mockSheets.spreadsheets.batchUpdate).not.toHaveBeenCalled();
  });

  it("deleteSavedFood returns false when the food is not found", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({
      data: { sheets: [{ properties: { title: "SavedFoods", sheetId: 3 } }] },
    });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [["other"]] } });
    const s = await load();
    expect(await s.deleteSavedFood("f1")).toBe(false);
  });

  it("deleteSavedFood returns false when the SavedFoods tab has no sheetId", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({
      data: { sheets: [{ properties: { title: "SavedFoods" } }] },
    });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [["f1"]] } });
    const s = await load();
    expect(await s.deleteSavedFood("f1")).toBe(false);
    expect(mockSheets.spreadsheets.batchUpdate).not.toHaveBeenCalled();
  });

  it("touchSavedFoodUsage no-ops when the food is missing", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [["other"]] } });
    const s = await load();
    await s.touchSavedFoodUsage("f1");
    expect(mockSheets.spreadsheets.values.update).not.toHaveBeenCalled();
  });
});

describe("goals schema", () => {
  it("treats a missing/zero legacy target as no-goal", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: {
        values: [
          ["timestamp", "target_calories", "target_protein_g", "target_carbs_g", "target_fats_g", "target_cholesterol_mg", "target_fibre_g"],
          ["2026-01-01", 2000, 150, 250, 70, 300, ""],
        ],
      },
    });
    const s = await load();
    const goals = await s.getActiveGoals();
    expect(goals.fibre_g).toEqual({ min: 0, max: 0 });
    expect(goals.protein_g.min).toBe(150); // positive floor still maps
  });

  it("writes the canonical header when the Goals tab is empty", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    mockSheets.spreadsheets.values.update.mockResolvedValue({ data: {} });
    mockSheets.spreadsheets.values.append.mockResolvedValue({ data: {} });
    const s = await load();
    await s.appendGoals(goals("2026-12-03"));
    expect(mockSheets.spreadsheets.values.update).toHaveBeenCalled();
    expect(mockSheets.spreadsheets.values.append).toHaveBeenCalled();
  });

  it("migrates legacy rows into the floor/ceiling schema on append", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: {
        values: [
          ["timestamp", "target_calories", "target_protein_g", "target_carbs_g", "target_fats_g", "target_cholesterol_mg", "target_fibre_g"],
          ["2026-01-01", 2000, 150, 250, 70, 300, 30],
        ],
      },
    });
    mockSheets.spreadsheets.values.update.mockResolvedValue({ data: {} });
    mockSheets.spreadsheets.values.append.mockResolvedValue({ data: {} });
    const s = await load();
    await s.appendGoals(goals("2026-12-03"));
    expect(mockSheets.spreadsheets.values.update).toHaveBeenCalled();
  });

  it("falls back to defaults when the header exists but has no data rows", async () => {
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: {
        values: [
          ["timestamp", "calories_min", "calories_max", "protein_g_min", "protein_g_max", "carbs_g_min", "carbs_g_max", "fats_g_min", "fats_g_max", "cholesterol_mg_min", "cholesterol_mg_max", "fibre_g_min", "fibre_g_max"],
        ],
      },
    });
    const s = await load();
    const goals = await s.getActiveGoals();
    expect(goals.protein_g.min).toBe(140); // DEFAULT_GOALS
  });
});

// --- local helpers --------------------------------------------------------

function makeReview(week_start: string) {
  return {
    id: `r-${week_start}`, week_start, generated_at: "t", model: "m", headline: "h", snippets: [],
    wins: [], watch_outs: [], note: "", body_markdown: "", focus_headline: "f", focus_detail: "d",
    focus_metric: { type: "none" as const, target: 0, direction: "around" as const, unit: "", label: "" },
    proposed_goals: null, goals_rationale: "", stats: null as never,
  };
}

function reviewValues(week_start: string, id: string): (string | number)[] {
  return [id, week_start, "g", "gpt", "h", "b", "f", "d", "[]", "{}", "null", "", "null", "[]"];
}

function goals(timestamp: string) {
  return {
    timestamp, calories: { min: 1800, max: 2200 }, protein_g: { min: 140, max: 0 },
    carbs_g: { min: 0, max: 250 }, fats_g: { min: 0, max: 70 },
    cholesterol_mg: { min: 0, max: 300 }, fibre_g: { min: 30, max: 0 },
  };
}

describe("unconfigured write", () => {
  it("throws when an unguarded writer runs without Sheets config", async () => {
    delete process.env.GOOGLE_PRIVATE_KEY;
    const s = await load();
    await expect(s.deleteLog("id1")).rejects.toThrow(/not configured/);
  });
});

describe("settings cache", () => {
  it("reuses the cached Settings tab across saves", async () => {
    mockSheets.spreadsheets.get.mockResolvedValue({
      data: { sheets: [{ properties: { title: "Settings", sheetId: 5 } }] },
    });
    mockSheets.spreadsheets.values.get.mockResolvedValue({ data: { values: [] } });
    mockSheets.spreadsheets.values.update.mockResolvedValue({ data: {} });
    const s = await load();
    await s.saveSettings({ activeFocus: null });
    await s.saveSettings({ activeFocus: null });
    expect(mockSheets.spreadsheets.get).toHaveBeenCalledTimes(1);
  });
});