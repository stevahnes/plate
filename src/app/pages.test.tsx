// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";

vi.mock("@/lib/data", () => ({
  loadHome: vi.fn(async () => ({ logs: [], goals: null, weekSplit: { enabled: false, weekendBoostPct: 20, calorieThresholdPct: 100, proteinThresholdPct: 95, minLoggedDays: 4 }, workouts: [], review: null, activeFocus: null, configured: true, error: null })),
  loadData: vi.fn(async () => ({ logs: [], goals: {}, weekSplit: { enabled: false, weekendBoostPct: 20, calorieThresholdPct: 100, proteinThresholdPct: 95, minLoggedDays: 4 }, configured: true, error: null })),
  loadDataSince: vi.fn(async () => ({ logs: [], goals: {}, weekSplit: { enabled: false, weekendBoostPct: 20, calorieThresholdPct: 100, proteinThresholdPct: 95, minLoggedDays: 4 }, configured: true, error: null })),
  loadWeekly: vi.fn(async () => ({ goals: {}, reviews: [], configured: true, error: null })),
  loadSettings: vi.fn(async () => ({ activeFocus: null, weekSplit: { enabled: false, weekendBoostPct: 20, calorieThresholdPct: 100, proteinThresholdPct: 95, minLoggedDays: 4 } })),
  loadGoals: vi.fn(async () => ({ goals: {}, weekSplit: { enabled: false, weekendBoostPct: 20, calorieThresholdPct: 100, proteinThresholdPct: 95, minLoggedDays: 4 }, configured: true, error: null })),
  loadSavedFoods: vi.fn(async () => ({ foods: [], configured: true, error: null })),
  TRENDS_WINDOW_DAYS: 35,
}));
vi.mock("@/lib/sheets", () => ({ isSheetsConfigured: vi.fn(() => true) }));
vi.mock("@/lib/ai", () => ({ isAIConfigured: vi.fn(() => true) }));
vi.mock("@/lib/auth", () => ({
  AUTH_COOKIE: "pt_auth",
  getSessionRole: vi.fn(async () => "edit"),
  isPasscodeConfigured: vi.fn(() => true),
  passcodeToken: vi.fn(async () => "tok"),
}));

vi.mock("@/components/config-banner", () => ({ ConfigBanner: () => null }));
vi.mock("@/components/error-banner", () => ({ ErrorBanner: () => null }));
vi.mock("@/components/dashboard/greeting", () => ({ Greeting: () => null }));
vi.mock("@/components/dashboard/coach-widget", () => ({ CoachWidget: () => null }));
vi.mock("@/components/dashboard/priorities-panel", () => ({ PrioritiesPanel: () => null, PrioritiesSkeleton: () => null }));
vi.mock("@/components/dashboard/weekly-focus-widget", () => ({ WeeklyFocusWidget: () => null }));
vi.mock("@/components/log/day-log", () => ({ DayLog: () => null, DayLogSkeleton: () => null }));
vi.mock("@/components/client-only", () => ({ ClientOnly: () => null, useIsClient: () => true }));
vi.mock("@/components/trends/trend-charts", () => ({ TrendCharts: () => null }));
vi.mock("@/components/weekly/weekly-review", () => ({ WeeklyReviewView: () => null, ReviewSkeleton: () => null }));
vi.mock("@/components/goals/goals-form", () => ({ GoalsForm: () => null }));
vi.mock("@/components/goals/week-split-form", () => ({ WeekSplitForm: () => null }));
vi.mock("@/components/foods/saved-food-form", () => ({ SavedFoodForm: () => null }));
vi.mock("@/components/foods/delete-food-button", () => ({ DeleteFoodButton: () => null }));
vi.mock("@/components/macro-pills", () => ({ MacroPills: () => null }));
vi.mock("@/components/add/meal-logger", () => ({ MealLogger: () => null }));
vi.mock("@/components/unlock-form", () => ({ UnlockForm: () => null, UnlockIcon: () => null }));

import Home from "./page";
import AddPage from "./add/page";
import FoodsPage from "./foods/page";
import GoalsPage from "./goals/page";
import LogPage from "./log/page";
import TrendsPage from "./trends/page";
import UnlockPage from "./unlock/page";
import WeeklyPage from "./weekly/page";
import { redirect } from "next/navigation";
import { getSessionRole, isPasscodeConfigured } from "@/lib/auth";
import { loadDataSince, loadSavedFoods } from "@/lib/data";
import type { SavedFood } from "@/lib/types";

const params = (p: object = {}) => ({ searchParams: Promise.resolve(p) }) as never;

async function renderPage(el: ReactElement) {
  const r = render(el);
  // Flush the Suspense boundaries (async server sub-components).
  await act(async () => {});
  return r;
}

describe("page wrappers", () => {
  it("render each route end-to-end (Suspense flushed)", async () => {
    await renderPage(await Home());
    await renderPage(await AddPage(params()));
    await renderPage(await FoodsPage(params()));
    await renderPage(await GoalsPage());
    await renderPage(await LogPage(params()));
    await renderPage(await TrendsPage());
    await renderPage(await UnlockPage(params()));
    await renderPage(await WeeklyPage());
    expect(true).toBe(true);
  });

  it("add page redirects when locked and view-only", async () => {
    process.env.APP_PASSCODE = "pw";
    vi.mocked(getSessionRole).mockResolvedValueOnce("view");
    await renderPage(await AddPage(params()));
    expect(redirect).toHaveBeenCalledWith("/");
    delete process.env.APP_PASSCODE;
  });

  it("unlock page redirects when no passcode is configured", async () => {
    vi.mocked(isPasscodeConfigured).mockReturnValueOnce(false);
    await renderPage(await UnlockPage(params()));
    expect(redirect).toHaveBeenCalledWith("/");
  });

  it("foods page lists saved foods", async () => {
    const rice: SavedFood = {
      id: "f1", name: "Rice", meal_type: "Lunch", location: "", serving_unit: "g", serving_size: 100,
      calories: 130, protein_g: 2, carbs_g: 28, fats_g: 0, cholesterol_mg: 0, fibre_g: 1,
      usage_count: 3, last_used_at: "", created_at: "",
    };
    const banana: SavedFood = { ...rice, id: "f2", name: "Banana", usage_count: 5 };
    vi.mocked(loadSavedFoods).mockResolvedValue({ foods: [rice, banana], configured: true, error: null } as never);
    await renderPage(await FoodsPage(params()));
    expect(await screen.findByText("Rice")).toBeTruthy();
    expect(screen.getByText("Banana")).toBeTruthy();
  });

  it("trends page shows the empty state", async () => {
    vi.mocked(loadDataSince).mockResolvedValue({ logs: [], goals: {}, configured: true, error: null } as never);
    await renderPage(await TrendsPage());
    expect(await screen.findByText(/No data yet/)).toBeTruthy();
  });

  it("trends page renders the charts when data exists", async () => {
    const log = {
      id: "l1", timestamp: new Date().toISOString(), date: "2026-12-04", meal_type: "Lunch",
      description: "x", calories: 500, protein_g: 30, carbs_g: 40, fats_g: 20,
      cholesterol_mg: 50, location: "", fibre_g: 5,
    };
    vi.mocked(loadDataSince).mockResolvedValue({ logs: [log], goals: {}, configured: true, error: null } as never);
    await renderPage(await TrendsPage());
    expect(screen.queryByText(/No data yet/)).toBeNull();
  });
});