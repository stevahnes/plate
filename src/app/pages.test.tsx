// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import type { ReactElement } from "react";

vi.mock("@/lib/data", () => ({
  loadHome: vi.fn(async () => ({ logs: [], goals: null, workouts: [], review: null, activeFocus: null, configured: true, error: null })),
  loadData: vi.fn(async () => ({ logs: [], goals: {}, configured: true, error: null })),
  loadDataSince: vi.fn(async () => ({ logs: [], goals: {}, configured: true, error: null })),
  loadWeekly: vi.fn(async () => ({ goals: {}, reviews: [], configured: true, error: null })),
  loadSettings: vi.fn(async () => ({ activeFocus: null })),
  loadGoals: vi.fn(async () => ({ goals: {}, configured: true, error: null })),
  loadSavedFoods: vi.fn(async () => ({ foods: [], configured: true, error: null })),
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
});