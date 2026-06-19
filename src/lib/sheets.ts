import "server-only";
import { google, sheets_v4 } from "googleapis";
import {
  DEFAULT_GOALS,
  type FrequentMeal,
  type GoalRange,
  type Goals,
  type MacroKey,
  type MealLog,
  type MealType,
} from "./types";
import { MACROS, type GoalKind } from "./macros";

const LOGS_SHEET = "Logs";
const GOALS_SHEET = "Goals";
const FREQUENTS_SHEET = "Frequents";

/** Macro columns, in the canonical order they appear in the Goals sheet. */
const GOAL_MACROS: MacroKey[] = [
  "calories",
  "protein_g",
  "carbs_g",
  "fats_g",
  "cholesterol_mg",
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
];

const GOALS_HEADER = [
  "timestamp",
  ...GOAL_MACROS.flatMap((k) => [`${k}_min`, `${k}_max`]),
];

const FREQUENTS_HEADER = [
  "id",
  "name",
  "meal_type",
  "description",
  "calories",
  "protein_g",
  "carbs_g",
  "fats_g",
  "cholesterol_mg",
  "created_at",
];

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
  for (const title of [LOGS_SHEET, GOALS_SHEET, FREQUENTS_SHEET]) {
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
  await ensureHeader(sheets, FREQUENTS_SHEET, FREQUENTS_HEADER);
  await ensureGoalsSchema(sheets);
}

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
  if (firstRow.length === 0) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: sheetId(),
      range: `${sheet}!A1`,
      valueInputOption: "RAW",
      requestBody: { values: [header] },
    });
  }
}

/** Reads every meal log. Returns [] when Sheets is not configured. */
export async function getLogs(): Promise<MealLog[]> {
  if (!isSheetsConfigured()) return [];
  const sheets = getClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId(),
    range: `${LOGS_SHEET}!A2:K`,
  });
  const rows = res.data.values ?? [];
  return rows
    .filter((r) => r[0])
    .map((r) => ({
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
    }));
}

/** Reads logs for a single YYYY-MM-DD date. */
export async function getLogsByDate(date: string): Promise<MealLog[]> {
  const all = await getLogs();
  return all.filter((l) => l.date === date);
}

/** Appends a single meal log row. */
export async function appendLog(log: MealLog): Promise<void> {
  const sheets = getClient();
  await sheets.spreadsheets.values.append({
    spreadsheetId: sheetId(),
    range: `${LOGS_SHEET}!A:K`,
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
        ],
      ],
    },
  });
}

/** Deletes the first row in `sheet` whose column A matches `id`. */
async function deleteRowById(sheet: string, id: string): Promise<boolean> {
  const sheets = getClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId(),
    range: `${sheet}!A2:A`,
  });
  const ids = res.data.values ?? [];
  const idx = ids.findIndex((r) => String(r[0]) === id);
  if (idx === -1) return false;

  // Resolve the numeric sheetId for the target tab.
  const meta = await sheets.spreadsheets.get({ spreadsheetId: sheetId() });
  const tab = (meta.data.sheets ?? []).find(
    (s) => s.properties?.title === sheet,
  );
  const gid = tab?.properties?.sheetId;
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

/** Deletes a log by id. Returns true if found. */
export async function deleteLog(id: string): Promise<boolean> {
  return deleteRowById(LOGS_SHEET, id);
}

/** Reads explicitly pinned frequent meals. Returns [] when Sheets is unset. */
export async function getFrequents(): Promise<FrequentMeal[]> {
  if (!isSheetsConfigured()) return [];
  const sheets = getClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId(),
    range: `${FREQUENTS_SHEET}!A2:J`,
  });
  const rows = res.data.values ?? [];
  return rows
    .filter((r) => r[0])
    .map((r) => ({
      id: String(r[0] ?? ""),
      name: String(r[1] ?? "") || undefined,
      meal_type: (r[2] as MealType) ?? "Snack",
      description: String(r[3] ?? ""),
      calories: num(r[4]),
      protein_g: num(r[5]),
      carbs_g: num(r[6]),
      fats_g: num(r[7]),
      cholesterol_mg: num(r[8]),
      source: "pinned" as const,
      occurrences: 0,
      lastUsed: String(r[9] ?? ""),
    }));
}

/** Appends a pinned frequent meal row. `lastUsed` is stored as `created_at`. */
export async function addFrequent(meal: FrequentMeal): Promise<void> {
  const sheets = getClient();
  await sheets.spreadsheets.values.append({
    spreadsheetId: sheetId(),
    range: `${FREQUENTS_SHEET}!A:J`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [
        [
          meal.id,
          meal.name ?? "",
          meal.meal_type,
          meal.description,
          meal.calories,
          meal.protein_g,
          meal.carbs_g,
          meal.fats_g,
          meal.cholesterol_mg,
          meal.lastUsed || new Date().toISOString(),
        ],
      ],
    },
  });
}

/** Removes a pinned frequent meal by id. Returns true if found. */
export async function removeFrequent(id: string): Promise<boolean> {
  return deleteRowById(FREQUENTS_SHEET, id);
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

  // Already on the new schema → nothing to do.
  if (header.includes("calories_min")) return;

  // Legacy schema → migrate every data row into the new layout.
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
