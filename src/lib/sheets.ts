import "server-only";
import { google, sheets_v4 } from "googleapis";
import {
  DEFAULT_GOALS,
  DEFAULT_WEEK_SPLIT,
  type GoalRange,
  type Goals,
  type MacroKey,
  type MealLog,
  type MealType,
  type SavedFood,
  type UsageRecord,
  type WeeklyFocusMetric,
  type WeeklyReview,
  type Workout,
  type WorkoutType,
  type CoachFeedback,
  type WeekSplitPolicy,
} from "./types";
import { MACROS, type GoalKind } from "./macros";
import { normalizeWeekSplit } from "./week-plan";

const LOGS_SHEET = "Logs";
const GOALS_SHEET = "Goals";
const USAGE_SHEET = "Usage";
const SAVED_FOODS_SHEET = "SavedFoods";
const WEEKLY_REVIEWS_SHEET = "WeeklyReviews";
const SETTINGS_SHEET = "Settings";
const WORKOUTS_SHEET = "Workouts";
const COACH_FEEDBACK_SHEET = "CoachFeedback";

/** Macro columns, in the canonical order they appear in the Goals sheet. */
const GOAL_MACROS: MacroKey[] = [
  "calories",
  "protein_g",
  "carbs_g",
  "fats_g",
  "cholesterol_mg",
  "fibre_g",
];

const MACRO_KIND: Record<MacroKey, GoalKind> = Object.fromEntries(
  MACROS.map((m) => [m.key, m.kind]),
) as Record<MacroKey, GoalKind>;

const LOGS_HEADER = [
  "id",
  "timestamp",
  "date",
  "meal_type",
  "description",
  "calories",
  "protein_g",
  "carbs_g",
  "fats_g",
  "cholesterol_mg",
  "location",
  "fibre_g",
];

const WORKOUTS_HEADER = ["id", "timestamp", "date", "type", "note"];

const COACH_FEEDBACK_HEADER = [
  "id",
  "timestamp",
  "date",
  "source",
  "model",
  "rating",
  "reason",
  "headline",
  "suggestion",
  "context",
];

const GOALS_HEADER = [
  "timestamp",
  ...GOAL_MACROS.flatMap((k) => [`${k}_min`, `${k}_max`]),
];

const USAGE_HEADER = [
  "timestamp",
  "date",
  "action",
  "model",
  "reasoning_effort",
  "images",
  "input_tokens",
  "cached_input_tokens",
  "output_tokens",
  "reasoning_tokens",
  "total_tokens",
  "cost_usd",
];

const SAVED_FOODS_HEADER = [
  "id",
  "name",
  "meal_type",
  "location",
  "serving_unit",
  "serving_size",
  "calories",
  "protein_g",
  "carbs_g",
  "fats_g",
  "cholesterol_mg",
  "usage_count",
  "last_used_at",
  "created_at",
  // Appended after the original columns so existing rows stay aligned.
  "fibre_g",
];

const WEEKLY_REVIEWS_HEADER = [
  "id",
  "week_start",
  "generated_at",
  "model",
  "headline",
  "body_markdown",
  "focus_headline",
  "focus_detail",
  "snippets_json",
  "focus_metric_json",
  "proposed_goals_json",
  "goals_rationale",
  "stats_json",
  // Appended later: structured { wins, watch_outs, note } for the concise recap.
  "body_json",
];

/**
 * Single-row document holding the live "weekly plan": the active focus plus the
 * weekday/weekend split policy. `week_split_json` was appended later — an older
 * two-column sheet migrates on the next write, since `ensureHeader` rewrites row
 * 1 whenever the stored header is a shorter prefix of this one.
 */
const SETTINGS_HEADER = ["updated_at", "active_focus_json", "week_split_json"];

/** True when the service account + spreadsheet env vars are present. */
export function isSheetsConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_SHEET_ID &&
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL &&
    process.env.GOOGLE_PRIVATE_KEY,
  );
}

let cachedClient: sheets_v4.Sheets | null = null;

function getClient(): sheets_v4.Sheets {
  if (cachedClient) return cachedClient;

  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const sheetId = process.env.GOOGLE_SHEET_ID;
  // Private keys are usually stored with escaped newlines in env files.
  const key = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (!email || !key || !sheetId) {
    throw new Error(
      "Google Sheets is not configured. Set GOOGLE_SHEET_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_PRIVATE_KEY.",
    );
  }

  const auth = new google.auth.JWT({
    email,
    key,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });

  cachedClient = google.sheets({ version: "v4", auth });
  return cachedClient;
}

function sheetId(): string {
  return process.env.GOOGLE_SHEET_ID as string;
}

function num(value: unknown): number {
  const n = typeof value === "number" ? value : parseFloat(String(value ?? ""));
  return Number.isFinite(n) ? n : 0;
}

/**
 * Ensures both tabs exist and have header rows. Safe to call repeatedly;
 * it only writes when something is missing.
 */
export async function ensureSheets(): Promise<void> {
  const sheets = getClient();
  const meta = await sheets.spreadsheets.get({ spreadsheetId: sheetId() });
  const existing = new Set(
    (meta.data.sheets ?? [])
      .map((s) => s.properties?.title)
      .filter(Boolean) as string[],
  );

  const requests: sheets_v4.Schema$Request[] = [];
  for (const title of [
    LOGS_SHEET,
    GOALS_SHEET,
    USAGE_SHEET,
    SAVED_FOODS_SHEET,
    WEEKLY_REVIEWS_SHEET,
    SETTINGS_SHEET,
    WORKOUTS_SHEET,
    COACH_FEEDBACK_SHEET,
  ]) {
    if (!existing.has(title)) {
      requests.push({ addSheet: { properties: { title } } });
    }
  }
  if (requests.length) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetId(),
      requestBody: { requests },
    });
  }

  await ensureHeader(sheets, LOGS_SHEET, LOGS_HEADER);
  await ensureHeader(sheets, USAGE_SHEET, USAGE_HEADER);
  await ensureHeader(sheets, SAVED_FOODS_SHEET, SAVED_FOODS_HEADER);
  await ensureHeader(sheets, WEEKLY_REVIEWS_SHEET, WEEKLY_REVIEWS_HEADER);
  await ensureHeader(sheets, SETTINGS_SHEET, SETTINGS_HEADER);
  await ensureHeader(sheets, WORKOUTS_SHEET, WORKOUTS_HEADER);
  await ensureHeader(sheets, COACH_FEEDBACK_SHEET, COACH_FEEDBACK_HEADER);
  await ensureGoalsSchema(sheets);
}

/**
 * Writes the header row when the tab is empty, and extends it when columns have
 * been *appended* to the schema (e.g. the later `fibre_g` column). Only ever
 * appends at the end, so an existing header is always a prefix of `header` and
 * rewriting row 1 leaves data rows aligned.
 */
async function ensureHeader(
  sheets: sheets_v4.Sheets,
  sheet: string,
  header: string[],
): Promise<void> {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId(),
    range: `${sheet}!1:1`,
  });
  const firstRow = res.data.values?.[0] ?? [];
  if (firstRow.length === 0 || firstRow.length < header.length) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: sheetId(),
      range: `${sheet}!A1`,
      valueInputOption: "RAW",
      requestBody: { values: [header] },
    });
  }
}

/** Parses one Logs data row into a MealLog. */
function parseLogRow(r: unknown[]): MealLog {
  return {
    id: String(r[0] ?? ""),
    timestamp: String(r[1] ?? ""),
    date: String(r[2] ?? ""),
    meal_type: (r[3] as MealType) ?? "Snack",
    description: String(r[4] ?? ""),
    calories: num(r[5]),
    protein_g: num(r[6]),
    carbs_g: num(r[7]),
    fats_g: num(r[8]),
    cholesterol_mg: num(r[9]),
    location: String(r[10] ?? ""),
    // Appended column — absent on rows written before fibre tracking → 0.
    fibre_g: num(r[11]),
  };
}

/** Reads the raw Logs rows, tolerant of a not-yet-created tab. */
async function readLogRows(): Promise<MealLog[]> {
  const sheets = getClient();
  let rows: unknown[][];
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId(),
      range: `${LOGS_SHEET}!A2:L`,
    });
    rows = res.data.values ?? [];
  } catch (err) {
    if (isMissingRangeError(err)) return [];
    throw err;
  }
  return rows.filter((r) => r[0]).map(parseLogRow);
}

/** Reads every meal log. Returns [] when Sheets is not configured. */
export async function getLogs(): Promise<MealLog[]> {
  if (!isSheetsConfigured()) return [];
  return readLogRows();
}

let logsTabReady = false;
let logsGid: number | null = null;

/** Creates the Logs tab + header if missing, and caches its numeric sheetId. */
async function ensureLogsTab(sheets: sheets_v4.Sheets): Promise<void> {
  if (logsTabReady) return;
  const meta = await sheets.spreadsheets.get({ spreadsheetId: sheetId() });
  const tab = (meta.data.sheets ?? []).find(
    (s) => s.properties?.title === LOGS_SHEET,
  );
  logsGid = tab?.properties?.sheetId ?? null;
  if (!tab) {
    const res = await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetId(),
      requestBody: { requests: [{ addSheet: { properties: { title: LOGS_SHEET } } }] },
    });
    logsGid = res.data.replies?.[0]?.addSheet?.properties?.sheetId ?? logsGid;
  }
  await ensureHeader(sheets, LOGS_SHEET, LOGS_HEADER);
  logsTabReady = true;
}

/** Appends a single meal log row. */
export async function appendLog(log: MealLog): Promise<void> {
  const sheets = getClient();
  await ensureLogsTab(sheets);
  await sheets.spreadsheets.values.append({
    spreadsheetId: sheetId(),
    range: `${LOGS_SHEET}!A:L`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [
        [
          log.id,
          log.timestamp,
          log.date,
          log.meal_type,
          log.description,
          log.calories,
          log.protein_g,
          log.carbs_g,
          log.fats_g,
          log.cholesterol_mg,
          log.location,
          log.fibre_g,
        ],
      ],
    },
  });
}

/** Reads every logged workout. Returns [] when Sheets is not configured. */
export async function getWorkouts(): Promise<Workout[]> {
  if (!isSheetsConfigured()) return [];
  const sheets = getClient();
  let rows: unknown[][];
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId(),
      range: `${WORKOUTS_SHEET}!A2:E`,
    });
    rows = res.data.values ?? [];
  } catch (err) {
    // Tab not created yet (first run before any workout is logged) → no workouts.
    if (isMissingRangeError(err)) return [];
    throw err;
  }
  return rows
    .filter((r) => r[0])
    .map((r) => ({
      id: String(r[0] ?? ""),
      timestamp: String(r[1] ?? ""),
      date: String(r[2] ?? ""),
      type: (r[3] as WorkoutType) ?? "Other",
      note: String(r[4] ?? ""),
    }));
}

let workoutsTabReady = false;

/** Creates the Workouts tab + header if missing. Cached per instance. */
async function ensureWorkoutsTab(sheets: sheets_v4.Sheets): Promise<void> {
  if (workoutsTabReady) return;
  const meta = await sheets.spreadsheets.get({ spreadsheetId: sheetId() });
  const exists = (meta.data.sheets ?? []).some(
    (s) => s.properties?.title === WORKOUTS_SHEET,
  );
  if (!exists) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetId(),
      requestBody: { requests: [{ addSheet: { properties: { title: WORKOUTS_SHEET } } }] },
    });
  }
  await ensureHeader(sheets, WORKOUTS_SHEET, WORKOUTS_HEADER);
  workoutsTabReady = true;
}

/** Appends a single workout row. */
export async function appendWorkout(workout: Workout): Promise<void> {
  const sheets = getClient();
  await ensureWorkoutsTab(sheets);
  await sheets.spreadsheets.values.append({
    spreadsheetId: sheetId(),
    range: `${WORKOUTS_SHEET}!A:E`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [[workout.id, workout.timestamp, workout.date, workout.type, workout.note]],
    },
  });
}

let coachFeedbackTabReady = false;

/** Creates the CoachFeedback tab + header if missing. Cached per instance. */
async function ensureCoachFeedbackTab(sheets: sheets_v4.Sheets): Promise<void> {
  if (coachFeedbackTabReady) return;
  const meta = await sheets.spreadsheets.get({ spreadsheetId: sheetId() });
  const exists = (meta.data.sheets ?? []).some(
    (s) => s.properties?.title === COACH_FEEDBACK_SHEET,
  );
  if (!exists) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetId(),
      requestBody: { requests: [{ addSheet: { properties: { title: COACH_FEEDBACK_SHEET } } }] },
    });
  }
  await ensureHeader(sheets, COACH_FEEDBACK_SHEET, COACH_FEEDBACK_HEADER);
  coachFeedbackTabReady = true;
}

/** Appends a single coach-feedback row. */
export async function appendCoachFeedback(fb: CoachFeedback): Promise<void> {
  const sheets = getClient();
  await ensureCoachFeedbackTab(sheets);
  await sheets.spreadsheets.values.append({
    spreadsheetId: sheetId(),
    range: `${COACH_FEEDBACK_SHEET}!A:J`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [
        [
          fb.id,
          fb.timestamp,
          fb.date,
          fb.source,
          fb.model,
          fb.rating,
          fb.reason,
          fb.headline,
          fb.suggestion,
          fb.context,
        ],
      ],
    },
  });
}

/** Deletes a log by id (removes its row). Returns true if found. */
export async function deleteLog(id: string): Promise<boolean> {
  const sheets = getClient();
  await ensureLogsTab(sheets);

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId(),
    range: `${LOGS_SHEET}!A2:A`,
  });
  const ids = res.data.values ?? [];
  const idx = ids.findIndex((r) => String(r[0]) === id);
  if (idx === -1) return false;

  const gid = logsGid;
  if (gid == null) return false;

  const rowIndex = idx + 1; // +1 because data starts at row 2 (0-based index 1)
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: sheetId(),
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: gid,
              dimension: "ROWS",
              startIndex: rowIndex,
              endIndex: rowIndex + 1,
            },
          },
        },
      ],
    },
  });
  return true;
}

/** Parses one SavedFoods data row. */
function parseSavedFoodRow(r: unknown[]): SavedFood {
  return {
    id: String(r[0] ?? ""),
    name: String(r[1] ?? ""),
    meal_type: (r[2] as MealType) ?? "Snack",
    location: String(r[3] ?? ""),
    serving_unit: String(r[4] ?? ""),
    serving_size: num(r[5]),
    calories: num(r[6]),
    protein_g: num(r[7]),
    carbs_g: num(r[8]),
    fats_g: num(r[9]),
    cholesterol_mg: num(r[10]),
    usage_count: num(r[11]),
    last_used_at: String(r[12] ?? ""),
    created_at: String(r[13] ?? ""),
    // Appended column — absent on rows written before fibre tracking → 0.
    fibre_g: num(r[14]),
  };
}

/** Reads the SavedFoods rows, tolerant of a not-yet-created tab. */
async function readSavedFoodRows(): Promise<SavedFood[]> {
  const sheets = getClient();
  let rows: unknown[][];
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId(),
      range: `${SAVED_FOODS_SHEET}!A2:O`,
    });
    rows = res.data.values ?? [];
  } catch (err) {
    if (isMissingRangeError(err)) return [];
    throw err;
  }
  return rows.filter((r) => r[0]).map(parseSavedFoodRow);
}

/** Reads every saved food. Returns [] when Sheets is not configured. */
export async function getSavedFoods(): Promise<SavedFood[]> {
  if (!isSheetsConfigured()) return [];
  return readSavedFoodRows();
}

let savedFoodsTabReady = false;
let savedFoodsGid: number | null = null;

/** Creates the SavedFoods tab + header if missing, and caches its numeric sheetId. */
async function ensureSavedFoodsTab(sheets: sheets_v4.Sheets): Promise<void> {
  if (savedFoodsTabReady) return;
  const meta = await sheets.spreadsheets.get({ spreadsheetId: sheetId() });
  const tab = (meta.data.sheets ?? []).find(
    (s) => s.properties?.title === SAVED_FOODS_SHEET,
  );
  savedFoodsGid = tab?.properties?.sheetId ?? null;
  if (!tab) {
    const res = await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetId(),
      requestBody: { requests: [{ addSheet: { properties: { title: SAVED_FOODS_SHEET } } }] },
    });
    savedFoodsGid = res.data.replies?.[0]?.addSheet?.properties?.sheetId ?? savedFoodsGid;
  }
  await ensureHeader(sheets, SAVED_FOODS_SHEET, SAVED_FOODS_HEADER);
  savedFoodsTabReady = true;
}

/** Appends a single saved-food row. */
export async function appendSavedFood(food: SavedFood): Promise<void> {
  const sheets = getClient();
  await ensureSavedFoodsTab(sheets);
  await sheets.spreadsheets.values.append({
    spreadsheetId: sheetId(),
    range: `${SAVED_FOODS_SHEET}!A:O`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [
        [
          food.id,
          food.name,
          food.meal_type,
          food.location,
          food.serving_unit,
          food.serving_size,
          food.calories,
          food.protein_g,
          food.carbs_g,
          food.fats_g,
          food.cholesterol_mg,
          food.usage_count,
          food.last_used_at,
          food.created_at,
          food.fibre_g,
        ],
      ],
    },
  });
}

/** Deletes a saved food by id (removes its row). Returns true if found. */
export async function deleteSavedFood(id: string): Promise<boolean> {
  const sheets = getClient();
  await ensureSavedFoodsTab(sheets);

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId(),
    range: `${SAVED_FOODS_SHEET}!A2:A`,
  });
  const ids = res.data.values ?? [];
  const idx = ids.findIndex((r) => String(r[0]) === id);
  if (idx === -1) return false;

  const gid = savedFoodsGid;
  if (gid == null) return false;

  const rowIndex = idx + 1;
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: sheetId(),
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: gid,
              dimension: "ROWS",
              startIndex: rowIndex,
              endIndex: rowIndex + 1,
            },
          },
        },
      ],
    },
  });
  return true;
}

/** Bumps a saved food's usage_count and last_used_at. No-ops if the food isn't found. */
export async function touchSavedFoodUsage(id: string): Promise<void> {
  const sheets = getClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId(),
    range: `${SAVED_FOODS_SHEET}!A2:L`,
  });
  const rows = res.data.values ?? [];
  const idx = rows.findIndex((r) => String(r[0]) === id);
  if (idx === -1) return;

  const currentCount = num(rows[idx][11]);
  const rowNumber = idx + 2; // header is row 1, data starts at row 2
  await sheets.spreadsheets.values.update({
    spreadsheetId: sheetId(),
    range: `${SAVED_FOODS_SHEET}!L${rowNumber}:M${rowNumber}`,
    valueInputOption: "RAW",
    requestBody: { values: [[currentCount + 1, new Date().toISOString()]] },
  });
}

let usageTabReady = false;

/**
 * Creates the Usage tab + header if they're missing. Cached per instance so we
 * only pay the metadata round-trip on the first append after a cold start.
 */
async function ensureUsageTab(sheets: sheets_v4.Sheets): Promise<void> {
  if (usageTabReady) return;
  const meta = await sheets.spreadsheets.get({ spreadsheetId: sheetId() });
  const exists = (meta.data.sheets ?? []).some(
    (s) => s.properties?.title === USAGE_SHEET,
  );
  if (!exists) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetId(),
      requestBody: { requests: [{ addSheet: { properties: { title: USAGE_SHEET } } }] },
    });
  }
  await ensureHeader(sheets, USAGE_SHEET, USAGE_HEADER);
  usageTabReady = true;
}

/**
 * Appends one AI-call usage row to the `Usage` tab. No-ops when Sheets is not
 * configured. Callers should treat failures as non-fatal (usage logging must
 * never break a meal save).
 */
export async function appendUsage(record: UsageRecord): Promise<void> {
  if (!isSheetsConfigured()) return;
  const sheets = getClient();
  await ensureUsageTab(sheets);
  await sheets.spreadsheets.values.append({
    spreadsheetId: sheetId(),
    range: `${USAGE_SHEET}!A:L`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [
        [
          record.timestamp,
          record.date,
          record.action,
          record.model,
          record.reasoning_effort,
          record.images,
          record.input_tokens,
          record.cached_input_tokens,
          record.output_tokens,
          record.reasoning_tokens,
          record.total_tokens,
          record.cost_usd,
        ],
      ],
    },
  });
}

/** Maps a header row to a name → column-index lookup. */
function headerIndex(header: unknown[]): Record<string, number> {
  const idx: Record<string, number> = {};
  header.forEach((name, i) => {
    const key = String(name ?? "").trim();
    if (key) idx[key] = i;
  });
  return idx;
}

/**
 * Parses a Goals row using the header to locate columns. Understands both the
 * current `<macro>_min` / `<macro>_max` schema and the legacy single
 * `target_<macro>` schema (which is mapped to a floor or ceiling per macro).
 */
function parseGoalsRow(row: unknown[], idx: Record<string, number>): Goals {
  const range = (key: MacroKey): GoalRange => {
    const minCol = idx[`${key}_min`];
    const maxCol = idx[`${key}_max`];
    if (minCol != null || maxCol != null) {
      return {
        min: minCol != null ? num(row[minCol]) : 0,
        max: maxCol != null ? num(row[maxCol]) : 0,
      };
    }
    // Legacy: a single target becomes a floor or ceiling based on macro kind.
    const legacyCol = idx[`target_${key}`];
    const legacy = legacyCol != null ? num(row[legacyCol]) : 0;
    if (legacy <= 0) return { min: 0, max: 0 };
    return MACRO_KIND[key] === "floor" ? { min: legacy, max: 0 } : { min: 0, max: legacy };
  };

  return {
    timestamp: String(row[idx["timestamp"] ?? 0] ?? ""),
    calories: range("calories"),
    protein_g: range("protein_g"),
    carbs_g: range("carbs_g"),
    fats_g: range("fats_g"),
    cholesterol_mg: range("cholesterol_mg"),
    fibre_g: range("fibre_g"),
  };
}

/** Serializes a Goals object into a row matching GOALS_HEADER. */
function serializeGoalsRow(goals: Goals): (string | number)[] {
  return [
    goals.timestamp,
    ...GOAL_MACROS.flatMap((k) => [goals[k].min, goals[k].max]),
  ];
}

/**
 * Ensures the Goals tab uses the current floor/ceiling schema. Writes the
 * header on an empty tab, and performs a one-time in-place migration of legacy
 * `target_*` rows (rewriting them into the new layout so columns stay aligned).
 */
async function ensureGoalsSchema(sheets: sheets_v4.Sheets): Promise<void> {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId(),
    range: `${GOALS_SHEET}!A1:Z`,
  });
  const values = res.data.values ?? [];
  const header = values[0] ?? [];

  // Empty tab → just lay down the canonical header.
  if (header.length === 0) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: sheetId(),
      range: `${GOALS_SHEET}!A1`,
      valueInputOption: "RAW",
      requestBody: { values: [GOALS_HEADER] },
    });
    return;
  }

  // Fully up to date (floor/ceiling schema *including* the fibre columns).
  if (header.includes("fibre_g_min")) return;

  // Otherwise migrate every data row into the current layout. This covers both
  // the legacy single-`target_*` schema and an earlier floor/ceiling schema that
  // predates the fibre columns — `parseGoalsRow` reads by header name, so any
  // missing macro simply parses as {0,0} ("no goal") and is written out aligned.
  const idx = headerIndex(header);
  const tsCol = idx["timestamp"] ?? 0;
  const dataRows = values.slice(1).filter((r) => r[tsCol]);
  const migrated = dataRows.map((r) => serializeGoalsRow(parseGoalsRow(r, idx)));

  await sheets.spreadsheets.values.update({
    spreadsheetId: sheetId(),
    range: `${GOALS_SHEET}!A1`,
    valueInputOption: "RAW",
    requestBody: { values: [GOALS_HEADER, ...migrated] },
  });
}

/** Reads the most recent (active) goals. Falls back to sane defaults. */
export async function getActiveGoals(): Promise<Goals> {
  if (!isSheetsConfigured()) return DEFAULT_GOALS;
  const sheets = getClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId(),
    range: `${GOALS_SHEET}!A1:Z`,
  });
  const values = res.data.values ?? [];
  const header = values[0] ?? [];
  if (header.length === 0) return DEFAULT_GOALS;

  const idx = headerIndex(header);
  const tsCol = idx["timestamp"] ?? 0;
  const rows = values.slice(1).filter((r) => r[tsCol]);
  if (rows.length === 0) return DEFAULT_GOALS;

  const parsed = rows.map((r) => parseGoalsRow(r, idx));
  parsed.sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));
  return parsed[0];
}

/** Appends a new goals row (newest wins), upgrading the schema if needed. */
export async function appendGoals(goals: Goals): Promise<void> {
  const sheets = getClient();
  await ensureGoalsSchema(sheets);
  await sheets.spreadsheets.values.append({
    spreadsheetId: sheetId(),
    range: `${GOALS_SHEET}!A:Z`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [serializeGoalsRow(goals)],
    },
  });
}

/* ------------------------------------------------------------------ */
/* Weekly reviews                                                      */
/* ------------------------------------------------------------------ */

/** Safe JSON.parse → fallback on any error (hand-edited cells, blanks). */
function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function parseWeeklyReviewRow(r: unknown[]): WeeklyReview {
  return {
    id: String(r[0] ?? ""),
    week_start: String(r[1] ?? ""),
    generated_at: String(r[2] ?? ""),
    model: String(r[3] ?? ""),
    headline: String(r[4] ?? ""),
    body_markdown: String(r[5] ?? ""),
    focus_headline: String(r[6] ?? ""),
    focus_detail: String(r[7] ?? ""),
    snippets: parseJson(r[8], [] as WeeklyReview["snippets"]),
    focus_metric: parseJson(r[9], {
      type: "none",
      target: 0,
      direction: "at_most",
      unit: "",
      label: "",
    } as WeeklyReview["focus_metric"]),
    proposed_goals: parseJson(r[10], null as WeeklyReview["proposed_goals"]),
    goals_rationale: String(r[11] ?? ""),
    stats: parseJson(r[12], null as unknown as WeeklyReview["stats"]),
    ...parseJson(r[13], {
      wins: [] as string[],
      watch_outs: [] as WeeklyReview["watch_outs"],
      note: "",
    }),
  };
}

function serializeWeeklyReviewRow(review: WeeklyReview): (string | number)[] {
  return [
    review.id,
    review.week_start,
    review.generated_at,
    review.model,
    review.headline,
    review.body_markdown,
    review.focus_headline,
    review.focus_detail,
    JSON.stringify(review.snippets ?? []),
    JSON.stringify(review.focus_metric ?? {}),
    JSON.stringify(review.proposed_goals ?? null),
    review.goals_rationale,
    JSON.stringify(review.stats ?? null),
    JSON.stringify({
      wins: review.wins ?? [],
      watch_outs: review.watch_outs ?? [],
      note: review.note ?? "",
    }),
  ];
}

/** True for the Sheets API error raised when a tab/range doesn't exist yet. */
function isMissingRangeError(err: unknown): boolean {
  const candidates = [
    (err as { message?: string })?.message,
    (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data
      ?.error?.message,
  ];
  return candidates.some(
    (m) => typeof m === "string" && m.includes("Unable to parse range"),
  );
}

/**
 * Reads every weekly review, newest week first. Returns [] when Sheets is
 * unconfigured — or when the `WeeklyReviews` tab doesn't exist yet (created
 * lazily on the first review), so a missing range means "no reviews".
 */
export async function getWeeklyReviews(): Promise<WeeklyReview[]> {
  if (!isSheetsConfigured()) return [];
  const sheets = getClient();
  let rows: unknown[][];
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId(),
      range: `${WEEKLY_REVIEWS_SHEET}!A2:N`,
    });
    rows = res.data.values ?? [];
  } catch (err) {
    if (isMissingRangeError(err)) return [];
    throw err;
  }
  return rows
    .filter((r) => r[1])
    .map(parseWeeklyReviewRow)
    .sort((a, b) => (a.week_start < b.week_start ? 1 : -1));
}

/** Reads the review for a given week (its Monday key), or null. */
export async function getWeeklyReview(weekStart: string): Promise<WeeklyReview | null> {
  const all = await getWeeklyReviews();
  return all.find((r) => r.week_start === weekStart) ?? null;
}

/**
 * Inserts or replaces the review for its `week_start` (one review per week, so
 * regenerating overwrites in place rather than piling up rows).
 */
export async function upsertWeeklyReview(review: WeeklyReview): Promise<void> {
  const sheets = getClient();
  await ensureWeeklyReviewsTab(sheets);
  const row = serializeWeeklyReviewRow(review);

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId(),
    range: `${WEEKLY_REVIEWS_SHEET}!A2:B`,
  });
  const rows = res.data.values ?? [];
  const idx = rows.findIndex((r) => String(r[1] ?? "") === review.week_start);

  if (idx === -1) {
    await sheets.spreadsheets.values.append({
      spreadsheetId: sheetId(),
      range: `${WEEKLY_REVIEWS_SHEET}!A:N`,
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values: [row] },
    });
    return;
  }

  const rowNumber = idx + 2; // header is row 1, data starts at row 2
  await sheets.spreadsheets.values.update({
    spreadsheetId: sheetId(),
    range: `${WEEKLY_REVIEWS_SHEET}!A${rowNumber}:N${rowNumber}`,
    valueInputOption: "RAW",
    requestBody: { values: [row] },
  });
}

let weeklyReviewsTabReady = false;

/** Creates the WeeklyReviews tab + header if missing. Cached per instance. */
async function ensureWeeklyReviewsTab(sheets: sheets_v4.Sheets): Promise<void> {
  if (weeklyReviewsTabReady) return;
  const meta = await sheets.spreadsheets.get({ spreadsheetId: sheetId() });
  const exists = (meta.data.sheets ?? []).some(
    (s) => s.properties?.title === WEEKLY_REVIEWS_SHEET,
  );
  if (!exists) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetId(),
      requestBody: {
        requests: [{ addSheet: { properties: { title: WEEKLY_REVIEWS_SHEET } } }],
      },
    });
  }
  await ensureHeader(sheets, WEEKLY_REVIEWS_SHEET, WEEKLY_REVIEWS_HEADER);
  weeklyReviewsTabReady = true;
}

/* ------------------------------------------------------------------ */
/* Settings — the live "weekly plan" (single-row document)            */
/* ------------------------------------------------------------------ */

export interface StoredSettings {
  activeFocus: WeeklyFocusMetric | null;
  weekSplit: WeekSplitPolicy;
}

/** The "nothing stored yet" document — no focus, split off. */
function emptySettings(): StoredSettings {
  return { activeFocus: null, weekSplit: { ...DEFAULT_WEEK_SPLIT } };
}

/** Reads the single-row Settings document. Missing tab/row → defaults. */
export async function getSettings(): Promise<StoredSettings> {
  if (!isSheetsConfigured()) return emptySettings();
  const sheets = getClient();
  let row: unknown[] | undefined;
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId(),
      range: `${SETTINGS_SHEET}!A2:C2`,
    });
    row = (res.data.values ?? [])[0];
  } catch (err) {
    if (isMissingRangeError(err)) return emptySettings();
    throw err;
  }
  if (!row) return emptySettings();
  return {
    activeFocus: parseJson(row[1], null as WeeklyFocusMetric | null),
    // `normalizeWeekSplit` also covers the legacy two-column row, where this
    // cell is simply absent, and any hand-edited nonsense in it.
    weekSplit: normalizeWeekSplit(parseJson(row[2], null)),
  };
}

let settingsTabReady = false;

/** Creates the Settings tab + header if missing. Cached per instance. */
async function ensureSettingsTab(sheets: sheets_v4.Sheets): Promise<void> {
  if (settingsTabReady) return;
  const meta = await sheets.spreadsheets.get({ spreadsheetId: sheetId() });
  const exists = (meta.data.sheets ?? []).some(
    (s) => s.properties?.title === SETTINGS_SHEET,
  );
  if (!exists) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetId(),
      requestBody: { requests: [{ addSheet: { properties: { title: SETTINGS_SHEET } } }] },
    });
  }
  await ensureHeader(sheets, SETTINGS_SHEET, SETTINGS_HEADER);
  settingsTabReady = true;
}

/**
 * Serializes `saveSettings`'s read-merge-write so two in-process writers (the
 * weekly review and the plan chat) can't interleave and clobber each other.
 * Cross-instance/deploy races still resolve last-write-wins on the single field.
 */
let settingsWriteChain: Promise<unknown> = Promise.resolve();

/** Upserts the single Settings row, merging the given fields over what's stored. */
export async function saveSettings(partial: {
  activeFocus?: WeeklyFocusMetric | null;
  weekSplit?: WeekSplitPolicy;
}): Promise<void> {
  const sheets = getClient();
  await ensureSettingsTab(sheets);

  const run = async () => {
    const current = await getSettings();
    const activeFocus =
      partial.activeFocus !== undefined ? partial.activeFocus : current.activeFocus;
    const weekSplit =
      partial.weekSplit !== undefined
        ? normalizeWeekSplit(partial.weekSplit)
        : current.weekSplit;
    await sheets.spreadsheets.values.update({
      spreadsheetId: sheetId(),
      range: `${SETTINGS_SHEET}!A2:C2`,
      valueInputOption: "RAW",
      requestBody: {
        values: [
          [
            new Date().toISOString(),
            JSON.stringify(activeFocus ?? null),
            JSON.stringify(weekSplit),
          ],
        ],
      },
    });
  };

  const result = settingsWriteChain.then(run, run);
  // Keep the chain alive even if a previous write rejected.
  settingsWriteChain = result.catch(() => {});
  await result;
}
