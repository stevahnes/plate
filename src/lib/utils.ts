import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { MealType } from "@/lib/types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatNumber(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return "0";
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Local YYYY-MM-DD for a given Date (defaults to now). */
export function toDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Local value for a <input type="datetime-local">, e.g. "2026-06-15T13:05". */
export function toDateTimeLocalValue(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/**
 * The day a UTC timestamp falls on *in the viewer's timezone* — the key every
 * day view groups and filters by. Timestamps are stored as UTC instants, so the
 * day they belong to is only knowable once a zone is applied; call this from the
 * client so that zone is the device's. `fallback` covers a hand-edited sheet row
 * with an unparseable timestamp (pass the row's stored `date`).
 */
export function dateKeyFromTimestamp(timestamp: string, fallback = ""): string {
  const d = new Date(timestamp);
  return Number.isNaN(d.getTime()) ? fallback : toDateKey(d);
}

/** Wall-clock time of a UTC timestamp in the viewer's timezone, e.g. "12:30 AM". */
export function formatLocalTime(timestamp: string): string {
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/**
 * YYYY-MM-DD for a given instant in an explicit IANA zone. Only needed where the
 * day key must be derived on the server in an explicit zone (e.g. the coach
 * context, which receives the browser's zone); elsewhere prefer
 * `toDateKey`/`dateKeyFromTimestamp`, which already follow the device.
 */
export function dateKeyInZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/**
 * Local hour (0-23) of an instant in an explicit IANA zone. `n % 24` normalizes
 * the "24" that some ICU builds return for midnight. Used server-side to compute
 * a logged meal/workout's local hour for time-aware coaching.
 */
export function hourInZone(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    hour12: false,
  }).formatToParts(date);
  const h = parts.find((p) => p.type === "hour")?.value ?? "0";
  const n = Number(h);
  return Number.isFinite(n) ? n % 24 : 0;
}

/**
 * Guards a caller-supplied redirect target so it can only point back into this
 * app. Rejects anything not rooted at "/", plus "//host" and "/\host", which
 * browsers resolve as protocol-relative external URLs.
 */
export function safeInternalPath(raw: string | undefined, fallback: string): string {
  if (!raw || !raw.startsWith("/")) return fallback;
  if (raw[1] === "/" || raw[1] === "\\") return fallback;
  return raw;
}

// Drinks/beverages aren't time-based, so they're never inferred here — they
// come from the AI estimate or a manual pick instead.
export function mealTypeForHour(hour: number): MealType {
  if (hour >= 5 && hour < 11) return "Breakfast";
  if (hour >= 11 && hour < 15) return "Lunch";
  if (hour >= 17 && hour < 22) return "Dinner";
  return "Snack";
}
