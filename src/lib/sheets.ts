import "server-only";
import { google, sheets_v4 } from "googleapis";
import {
  DEFAULT_GOALS,
  type Goals,
  type MealLog,
  type MealType,
} from "./types";

const LOGS_SHEET = "Logs";
const GOALS_SHEET = "Goals";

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
  "target_calories",
  "target_protein_g",
  "target_carbs_g",
  "target_fats_g",
  "target_cholesterol_mg",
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
  for (const title of [LOGS_SHEET, GOALS_SHEET]) {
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
  await ensureHeader(sheets, GOALS_SHEET, GOALS_HEADER);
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

/** Deletes a log by id (clears its row). Returns true if found. */
export async function deleteLog(id: string): Promise<boolean> {
  const sheets = getClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId(),
    range: `${LOGS_SHEET}!A2:A`,
  });
  const ids = res.data.values ?? [];
  const idx = ids.findIndex((r) => String(r[0]) === id);
  if (idx === -1) return false;

  // Resolve the numeric sheetId for the Logs tab.
  const meta = await sheets.spreadsheets.get({ spreadsheetId: sheetId() });
  const tab = (meta.data.sheets ?? []).find(
    (s) => s.properties?.title === LOGS_SHEET,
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

/** Reads the most recent (active) goals. Falls back to sane defaults. */
export async function getActiveGoals(): Promise<Goals> {
  if (!isSheetsConfigured()) return DEFAULT_GOALS;
  const sheets = getClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId(),
    range: `${GOALS_SHEET}!A2:F`,
  });
  const rows = (res.data.values ?? []).filter((r) => r[0]);
  if (rows.length === 0) return DEFAULT_GOALS;

  const parsed: Goals[] = rows.map((r) => ({
    timestamp: String(r[0] ?? ""),
    target_calories: num(r[1]),
    target_protein_g: num(r[2]),
    target_carbs_g: num(r[3]),
    target_fats_g: num(r[4]),
    target_cholesterol_mg: num(r[5]),
  }));

  parsed.sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));
  return parsed[0];
}

/** Appends a new goals row (newest wins). */
export async function appendGoals(goals: Goals): Promise<void> {
  const sheets = getClient();
  await sheets.spreadsheets.values.append({
    spreadsheetId: sheetId(),
    range: `${GOALS_SHEET}!A:F`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [
        [
          goals.timestamp,
          goals.target_calories,
          goals.target_protein_g,
          goals.target_carbs_g,
          goals.target_fats_g,
          goals.target_cholesterol_mg,
        ],
      ],
    },
  });
}
