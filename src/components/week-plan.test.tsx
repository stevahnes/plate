// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/app/actions/week-plan", () => ({
  saveWeekSplit: vi.fn(async (p) => ({ ok: true, policy: p })),
}));

import { WeekSplitForm } from "./goals/week-split-form";
import { WeekPlanBadge } from "./week-plan-badge";
import { saveWeekSplit } from "@/app/actions/week-plan";
import { effectiveGoalsForDay } from "@/lib/week-plan";
import { DayLog } from "./log/day-log";
import {
  DEFAULT_GOALS,
  DEFAULT_WEEK_SPLIT,
  type MealLog,
  type WeekSplitPolicy,
} from "@/lib/types";

const ON: WeekSplitPolicy = { ...DEFAULT_WEEK_SPLIT, enabled: true };

const FRI = "2026-12-11";
const SAT = "2026-12-12";
const MON = "2026-12-07";

function monThu(calories: number, protein: number, loggedDays = 4) {
  return Array.from({ length: 4 }, (_, i) => ({
    calories: i < loggedDays ? calories / Math.max(1, loggedDays) : 0,
    protein_g: i < loggedDays ? protein / Math.max(1, loggedDays) : 0,
    logged: i < loggedDays,
  }));
}

describe("WeekPlanBadge", () => {
  it("renders nothing when the split is off", () => {
    const plan = effectiveGoalsForDay({
      dayKey: SAT,
      base: DEFAULT_GOALS,
      policy: DEFAULT_WEEK_SPLIT,
    });
    const { container } = render(<WeekPlanBadge plan={plan} />);
    expect(container.firstChild).toBeNull();
  });

  it("labels a strict weekday and a relaxed weekend", () => {
    const weekday = effectiveGoalsForDay({ dayKey: MON, base: DEFAULT_GOALS, policy: ON });
    const { unmount } = render(<WeekPlanBadge plan={weekday} />);
    expect(screen.getByText("Weekday · strict")).toBeTruthy();
    unmount();

    const weekend = effectiveGoalsForDay({ dayKey: SAT, base: DEFAULT_GOALS, policy: ON });
    render(<WeekPlanBadge plan={weekend} />);
    expect(screen.getByText("Weekend · relaxed")).toBeTruthy();
  });

  it("labels both Friday outcomes", () => {
    const relaxed = effectiveGoalsForDay({
      dayKey: FRI,
      base: DEFAULT_GOALS,
      policy: ON,
      monThu: monThu(7600, 560),
    });
    const { unmount } = render(<WeekPlanBadge plan={relaxed} className="x" />);
    expect(screen.getByText("Friday · relaxed")).toBeTruthy();
    unmount();

    const strict = effectiveGoalsForDay({
      dayKey: FRI,
      base: DEFAULT_GOALS,
      policy: ON,
      monThu: monThu(9000, 560),
    });
    render(<WeekPlanBadge plan={strict} />);
    expect(screen.getByText("Friday · strict")).toBeTruthy();
  });
});

describe("WeekSplitForm", () => {
  it("renders the toggle, the four settings and the derived preview", () => {
    render(<WeekSplitForm initial={ON} base={DEFAULT_GOALS} disabled={false} />);
    expect(screen.getByLabelText("Split weekdays and weekends")).toBeTruthy();
    expect(screen.getByText(/Weekend boost/)).toBeTruthy();
    expect(screen.getByText(/Friday calorie threshold/)).toBeTruthy();
    expect(screen.getByText(/Friday protein threshold/)).toBeTruthy();
    expect(screen.getByText(/Days logged required/)).toBeTruthy();
    // Derived targets table: tightened weekday band and relaxed weekend band.
    expect(screen.getByText("1,703–2,081 kcal")).toBeTruthy();
    expect(screen.getByText("2,043–2,497 kcal")).toBeTruthy();
  });

  it("shows that the week total matches 7 base days", () => {
    render(<WeekSplitForm initial={ON} base={DEFAULT_GOALS} disabled={false} />);
    expect(screen.getByText(/Week total: 15,399 kcal/)).toBeTruthy();
    expect(screen.getByText(/base 7 × 2,200 = 15,400 kcal/)).toBeTruthy();
  });

  it("previews the split even while it is switched off", () => {
    render(<WeekSplitForm initial={DEFAULT_WEEK_SPLIT} base={DEFAULT_GOALS} disabled={false} />);
    expect(screen.getByLabelText("Split weekdays and weekends")).not.toBeChecked();
    // Still the derived numbers, not a collapsed base row.
    expect(screen.getByText("1,703–2,081 kcal")).toBeTruthy();
  });

  it("recomputes the preview when the boost changes", () => {
    render(<WeekSplitForm initial={ON} base={DEFAULT_GOALS} disabled={false} />);
    fireEvent.change(screen.getByLabelText(/Weekend boost/), { target: { value: "50" } });
    // +50% → weekday 7/8 of base, weekend 1.5× that.
    expect(screen.getByText("1,575–1,925 kcal")).toBeTruthy();
    expect(screen.getByText("2,363–2,888 kcal")).toBeTruthy();
  });

  it("holds the protein floor in the preview at any boost", () => {
    render(<WeekSplitForm initial={ON} base={DEFAULT_GOALS} disabled={false} />);
    fireEvent.change(screen.getByLabelText(/Weekend boost/), { target: { value: "80" } });
    // Weekday column shows the bare floor; the weekend cell marks it "· held".
    expect(screen.getByText("≥ 140 g")).toBeTruthy();
    expect(screen.getByText(/≥ 140 g · held/)).toBeTruthy();
    expect(screen.getByText(/≥ 30 g · held/)).toBeTruthy();
  });

  it("saves the policy and re-syncs to what the server stored", async () => {
    // The inputs carry native min/max, so the browser blocks an out-of-range
    // submit before it ever reaches the action — the server-side clamp is the
    // backstop for a hand-edited sheet, not for this form. Here the server
    // simply stores a different value than was sent, and the form follows it.
    vi.mocked(saveWeekSplit).mockResolvedValueOnce({
      ok: true,
      policy: { ...ON, weekendBoostPct: 35 },
    });
    render(<WeekSplitForm initial={ON} base={DEFAULT_GOALS} disabled={false} />);
    fireEvent.change(screen.getByLabelText(/Weekend boost/), { target: { value: "40" } });
    fireEvent.click(screen.getByText("Save week plan"));

    await waitFor(() => expect(saveWeekSplit).toHaveBeenCalled());
    expect(vi.mocked(saveWeekSplit).mock.calls[0][0].weekendBoostPct).toBe(40);
    expect(await screen.findByText("Saved!")).toBeTruthy();
    expect(screen.getByLabelText(/Weekend boost/)).toHaveValue(35);
  });

  it("toggles the split on and sends it", async () => {
    render(<WeekSplitForm initial={DEFAULT_WEEK_SPLIT} base={DEFAULT_GOALS} disabled={false} />);
    fireEvent.click(screen.getByLabelText("Split weekdays and weekends"));
    fireEvent.click(screen.getByText("Save week plan"));
    await waitFor(() => expect(saveWeekSplit).toHaveBeenCalled());
    expect(vi.mocked(saveWeekSplit).mock.calls[0][0].enabled).toBe(true);
  });

  it("surfaces a save error", async () => {
    vi.mocked(saveWeekSplit).mockResolvedValueOnce({ ok: false, error: "sheet down" });
    render(<WeekSplitForm initial={ON} base={DEFAULT_GOALS} disabled={false} />);
    fireEvent.click(screen.getByText("Save week plan"));
    expect(await screen.findByText("sheet down")).toBeTruthy();
  });

  it("surfaces a thrown save error", async () => {
    vi.mocked(saveWeekSplit).mockRejectedValueOnce(new Error("boom"));
    render(<WeekSplitForm initial={ON} base={DEFAULT_GOALS} disabled={false} />);
    fireEvent.click(screen.getByText("Save week plan"));
    expect(await screen.findByText("boom")).toBeTruthy();
  });

  it("renders read-only without a save button", () => {
    render(<WeekSplitForm initial={ON} base={DEFAULT_GOALS} disabled={false} readOnly />);
    expect(screen.queryByText("Save week plan")).toBeNull();
    expect(screen.getByText(/view-only access/)).toBeTruthy();
  });

  it("warns when Sheets is not connected", () => {
    render(<WeekSplitForm initial={ON} base={DEFAULT_GOALS} disabled />);
    expect(screen.getByText(/Connect Google Sheets/)).toBeTruthy();
  });

  it("hides the week total when no calorie goal is set", () => {
    render(
      <WeekSplitForm
        initial={ON}
        base={{ ...DEFAULT_GOALS, calories: { min: 0, max: 0 } }}
        disabled={false}
      />,
    );
    expect(screen.queryByText(/Week total/)).toBeNull();
  });

  it("reads whichever calorie bound is set for the week total", () => {
    render(
      <WeekSplitForm
        initial={ON}
        base={{ ...DEFAULT_GOALS, calories: { min: 1800, max: 0 } }}
        disabled={false}
      />,
    );
    expect(screen.getByText(/base 7 × 1,800 = 12,600 kcal/)).toBeTruthy();
  });
});

/* ------------------------------------------------------------------ */
/* The split as the day views actually render it                        */
/* ------------------------------------------------------------------ */

function mealLog(date: string, over: Partial<MealLog> = {}): MealLog {
  return {
    id: date,
    timestamp: `${date}T12:00:00.000Z`,
    date,
    meal_type: "Lunch",
    description: "x",
    calories: 1900,
    protein_g: 140,
    carbs_g: 200,
    fats_g: 60,
    cholesterol_mg: 200,
    fibre_g: 30,
    location: "",
    ...over,
  };
}

describe("DayLog with the split on", () => {
  it("judges a viewed Saturday against the relaxed ceiling", () => {
    render(
      <DayLog
        logs={[mealLog(SAT, { calories: 2300 })]}
        goals={DEFAULT_GOALS}
        weekSplit={ON}
        isEditor={false}
        dateParam={SAT}
      />,
    );
    expect(screen.getByText("Weekend · relaxed")).toBeTruthy();
    // 2,300 sits over the 2,200 base ceiling but inside the 2,043–2,497 weekend
    // band, so the ring must read as in range rather than over.
    expect(screen.getByText("In range")).toBeTruthy();
    expect(screen.queryByText(/kcal over/)).toBeNull();
  });

  it("would call that same Saturday over against the base goals", () => {
    // Pins why the split matters: identical intake, opposite verdict.
    render(
      <DayLog
        logs={[mealLog(SAT, { calories: 2300 })]}
        goals={DEFAULT_GOALS}
        weekSplit={DEFAULT_WEEK_SPLIT}
        isEditor={false}
        dateParam={SAT}
      />,
    );
    expect(screen.getByText("100 kcal over")).toBeTruthy();
  });

  it("judges a viewed Monday against the tightened ceiling", () => {
    render(
      <DayLog
        logs={[mealLog(MON, { calories: 2100 })]}
        goals={DEFAULT_GOALS}
        weekSplit={ON}
        isEditor={false}
        dateParam={MON}
      />,
    );
    expect(screen.getByText("Weekday · strict")).toBeTruthy();
    // 2,100 is under the 2,200 base ceiling but over the 2,081 weekday one.
    expect(screen.getByText("19 kcal over")).toBeTruthy();
  });

  it("shows no badge at all when the split is off", () => {
    render(
      <DayLog
        logs={[mealLog(SAT)]}
        goals={DEFAULT_GOALS}
        weekSplit={DEFAULT_WEEK_SPLIT}
        isEditor={false}
        dateParam={SAT}
      />,
    );
    expect(screen.queryByText(/relaxed|strict/)).toBeNull();
  });

  it("explains a relaxed Friday on the day being viewed", () => {
    // Mon–Thu at 1,900 each = 7,600, under the 8,324 weekday budget.
    const week = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"].map((d) => mealLog(d));
    render(
      <DayLog
        logs={[...week, mealLog(FRI)]}
        goals={DEFAULT_GOALS}
        weekSplit={ON}
        isEditor={false}
        dateParam={FRI}
      />,
    );
    expect(screen.getByText("Friday · relaxed")).toBeTruthy();
    expect(screen.getByText(/724 kcal under budget/)).toBeTruthy();
  });

  it("explains a strict Friday on the day being viewed", () => {
    // Mon–Thu at 2,400 each = 9,600, over the 8,324 weekday budget.
    const week = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"].map((d) =>
      mealLog(d, { calories: 2400 }),
    );
    render(
      <DayLog
        logs={[...week, mealLog(FRI)]}
        goals={DEFAULT_GOALS}
        weekSplit={ON}
        isEditor={false}
        dateParam={FRI}
      />,
    );
    expect(screen.getByText("Friday · strict")).toBeTruthy();
    expect(screen.getByText(/over budget/)).toBeTruthy();
  });
});
