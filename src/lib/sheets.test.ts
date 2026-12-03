import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MealLog } from "./types";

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

describe("getLogsSince", () => {
  it("filters to the requested UTC window", async () => {
    const recent = "2026-12-01T12:00:00Z";
    const old = "2000-01-01T12:00:00Z";
    const recentRow = ["id1", recent, "2026-12-01", "Lunch", "x", 500, 30, 40, 20, 50, "", 5];
    const oldRow = ["id2", old, "2000-01-01", "Snack", "y", 90, 0, 22, 0, 0, "", 0];
    mockSheets.spreadsheets.values.get.mockResolvedValue({
      data: { values: [recentRow, oldRow] },
    });
    const s = await load();
    const logs = await s.getLogsSince(30);
    expect(logs).toHaveLength(1);
    expect(logs[0].timestamp).toBe(recent);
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
    await expect(s.getSettings()).resolves.toEqual({ activeFocus: null });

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
    const review = {
      id: "r1", week_start: "2026-11-30", generated_at: "t", model: "m", headline: "h", snippets: [],
      wins: [], watch_outs: [], note: "", body_markdown: "", focus_headline: "f", focus_detail: "d",
      focus_metric: { type: "none" as const, target: 0, direction: "around" as const, unit: "", label: "" },
      proposed_goals: null, goals_rationale: "", stats: null as never,
    };
    await s.upsertWeeklyReview(review);
    expect(mockSheets.spreadsheets.values.append).toHaveBeenCalledWith(
      expect.objectContaining({ range: "WeeklyReviews!A:N" }),
    );
  });
});