// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/app/actions/workouts", () => ({ logWorkout: vi.fn().mockResolvedValue({ ok: true }) }));
vi.mock("@/app/actions/coach", () => ({ getStageCoaching: vi.fn().mockResolvedValue({ ok: false, error: "x" }) }));
vi.mock("@/components/dashboard/log-workout", () => ({
  LogWorkout: () => <div data-testid="log-workout" />,
}));

import { CoachWidget } from "./dashboard/coach-widget";
import { WeeklyFocusWidget } from "./dashboard/weekly-focus-widget";
import { PrioritiesPanel, PrioritiesSkeleton } from "./dashboard/priorities-panel";
import {
  DEFAULT_GOALS,
  DEFAULT_WEEK_SPLIT,
  type MealLog,
  type WeeklyReview,
  type Workout,
} from "@/lib/types";
import { toDateKey } from "@/lib/utils";
import { getStageCoaching } from "@/app/actions/coach";

const review: WeeklyReview = {
  id: "r1", week_start: "2026-11-30", generated_at: "", model: "gpt",
  headline: "Solid week", snippets: [], wins: [], watch_outs: [], note: "",
  body_markdown: "", focus_headline: "Keep protein up", focus_detail: "140g daily",
  focus_metric: { type: "protein_daily_avg", target: 140, direction: "at_least", unit: "g", label: "Avg protein" },
  proposed_goals: null, goals_rationale: "", stats: null as never,
};

describe("CoachWidget", () => {
  it("renders the input and quick prompts", () => {
    render(<CoachWidget />);
    expect(screen.getByPlaceholderText(/peckish/)).toBeTruthy();
    expect(screen.getByText("Ask your coach")).toBeTruthy();
  });
});

describe("WeeklyFocusWidget", () => {
  it("renders the focus when a review exists", () => {
    render(<WeeklyFocusWidget review={review} logs={[]} activeFocus={null} />);
    expect(screen.getByText("Keep protein up")).toBeTruthy();
  });

  it("invites the first review when none exists", () => {
    render(<WeeklyFocusWidget review={null} logs={[]} activeFocus={null} />);
    expect(screen.getByText(/No weekly review yet/)).toBeTruthy();
  });
});

function mealLog(overrides: Partial<MealLog> = {}): MealLog {
  return {
    id: "l1",
    timestamp: new Date().toISOString(),
    date: toDateKey(),
    meal_type: "Lunch",
    description: "Chicken rice",
    calories: 620,
    protein_g: 35,
    carbs_g: 70,
    fats_g: 18,
    cholesterol_mg: 80,
    location: "Hawker",
    fibre_g: 4,
    ...overrides,
  };
}

describe("PrioritiesPanel", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renders with no meals logged today", () => {
    localStorage.setItem("home-panel-view", "today");
    render(<PrioritiesPanel logs={[]} goals={DEFAULT_GOALS} weekSplit={DEFAULT_WEEK_SPLIT} workouts={[]} />);
    expect(screen.getByText(/Nothing logged yet today/)).toBeTruthy();
  });

  // R5 — the guard that was missing, and why the regression shipped green: the
  // suite only ever asserted the empty state.
  it("shows the day's progress when a meal is logged today", () => {
    localStorage.setItem("home-panel-view", "today");
    render(<PrioritiesPanel logs={[mealLog()]} goals={DEFAULT_GOALS} weekSplit={DEFAULT_WEEK_SPLIT} workouts={[]} />);

    expect(screen.queryByText(/Nothing logged yet today/)).toBeNull();
    expect(screen.getByText("Eaten")).toBeTruthy();
    expect(screen.getByText("Protein")).toBeTruthy();
  });

  // R6 — a row whose `timestamp` won't parse still belongs to the day its
  // `date` column names, exactly as on /log.
  it("counts a log whose timestamp is unparseable but whose date is today", () => {
    localStorage.setItem("home-panel-view", "today");
    render(
      <PrioritiesPanel
        logs={[mealLog({ timestamp: "", date: toDateKey() })]}
        goals={DEFAULT_GOALS}
        weekSplit={DEFAULT_WEEK_SPLIT}
        workouts={[]}
      />,
    );

    expect(screen.queryByText(/Nothing logged yet today/)).toBeNull();
    expect(screen.getByText("Eaten")).toBeTruthy();
  });

  it("ignores a log from another day", () => {
    localStorage.setItem("home-panel-view", "today");
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    render(
      <PrioritiesPanel
        logs={[mealLog({ timestamp: yesterday.toISOString(), date: toDateKey(yesterday) })]}
        goals={DEFAULT_GOALS}
        weekSplit={DEFAULT_WEEK_SPLIT}
        workouts={[]}
      />,
    );

    expect(screen.getByText(/Nothing logged yet today/)).toBeTruthy();
  });

  // R7 — an empty `logs` after a failed read is not an empty day.
  it("reports a failed read instead of claiming nothing was logged", () => {
    localStorage.setItem("home-panel-view", "today");
    render(
      <PrioritiesPanel logs={[]} goals={DEFAULT_GOALS} weekSplit={DEFAULT_WEEK_SPLIT} workouts={[]} logsUnavailable />,
    );

    expect(screen.queryByText(/Nothing logged yet today/)).toBeNull();
    expect(screen.getByText(/Couldn't load today's meals/)).toBeTruthy();
  });

  it("does not ask the coach for a nudge while the day is unknown", () => {
    // A workout read can succeed while the logs read fails, which would
    // otherwise hand the coach a real trigger alongside an empty day and have it
    // coach on a meal picture that just didn't load.
    localStorage.setItem("home-panel-view", "today");
    const workout: Workout = {
      id: "w1",
      timestamp: new Date().toISOString(),
      date: toDateKey(),
      type: "Run",
      note: "",
    };

    render(
      <PrioritiesPanel
        logs={[]}
        goals={DEFAULT_GOALS}
        weekSplit={DEFAULT_WEEK_SPLIT}
        workouts={[workout]}
        logsUnavailable
      />,
    );

    expect(getStageCoaching).not.toHaveBeenCalled();
    expect(screen.queryByText(/Coaching…/)).toBeNull();
  });

  it("does ask the coach once the day is known", () => {
    localStorage.setItem("home-panel-view", "today");
    render(<PrioritiesPanel logs={[mealLog()]} goals={DEFAULT_GOALS} weekSplit={DEFAULT_WEEK_SPLIT} workouts={[]} />);
    expect(getStageCoaching).toHaveBeenCalled();
  });

  // G10 — Home now ships a 10-day window; the Mon–Sun pacing view has to still
  // have everything it needs from it.
  it("renders the 'This week' pacing view", () => {
    localStorage.setItem("home-panel-view", "week");
    const { container } = render(<PrioritiesPanel logs={[]} goals={DEFAULT_GOALS} weekSplit={DEFAULT_WEEK_SPLIT} workouts={[]} />);
    expect(container.innerHTML.length).toBeGreaterThan(0);
  });

  it("pacing view counts this week's logs from the windowed list", () => {
    localStorage.setItem("home-panel-view", "week");
    const week = [0, 1, 2].map((n) => {
      const d = new Date();
      d.setDate(d.getDate() - n);
      return mealLog({ id: `w${n}`, timestamp: d.toISOString(), date: toDateKey(d) });
    });
    render(<PrioritiesPanel logs={week} goals={DEFAULT_GOALS} weekSplit={DEFAULT_WEEK_SPLIT} workouts={[]} />);
    expect(screen.getByText(/kcal (left|over) today|Logged so far today/)).toBeTruthy();
  });

  it("defaults to the week view late in the day", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 4, 22, 0, 0) });
    try {
      render(<PrioritiesPanel logs={[]} goals={DEFAULT_GOALS} weekSplit={DEFAULT_WEEK_SPLIT} workouts={[]} />);
      expect(screen.getByText("Open log")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("switches to the week view and remembers it", () => {
    localStorage.setItem("home-panel-view", "today");
    render(<PrioritiesPanel logs={[]} goals={DEFAULT_GOALS} weekSplit={DEFAULT_WEEK_SPLIT} workouts={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "This week" }));
    expect(localStorage.getItem("home-panel-view")).toBe("week");
    expect(screen.getByText("Open log")).toBeTruthy();
  });

  it("coaches on the latest meal", () => {
    localStorage.setItem("home-panel-view", "today");
    const now = Date.now();
    const earlier = mealLog({ id: "a", timestamp: new Date(now - 2 * 3600e3).toISOString() });
    const later = mealLog({ id: "b", timestamp: new Date(now).toISOString() });
    render(<PrioritiesPanel logs={[later, earlier]} goals={DEFAULT_GOALS} weekSplit={DEFAULT_WEEK_SPLIT} workouts={[]} />);
    expect(getStageCoaching).toHaveBeenCalledWith(
      expect.objectContaining({ trigger: expect.objectContaining({ eventIso: later.timestamp }) }),
    );
  });

  it("coaches on the latest workout", () => {
    localStorage.setItem("home-panel-view", "today");
    const now = Date.now();
    const w1: Workout = { id: "w1", timestamp: new Date(now - 2 * 3600e3).toISOString(), date: toDateKey(), type: "Run", note: "" };
    const w2: Workout = { id: "w2", timestamp: new Date(now).toISOString(), date: toDateKey(), type: "Yoga", note: "" };
    render(<PrioritiesPanel logs={[]} goals={DEFAULT_GOALS} weekSplit={DEFAULT_WEEK_SPLIT} workouts={[w2, w1]} />);
    expect(getStageCoaching).toHaveBeenCalledWith(
      expect.objectContaining({ trigger: expect.objectContaining({ kind: "workout", workoutType: "Yoga" }) }),
    );
  });

  it("degrades when the nudge fetch fails", async () => {
    localStorage.setItem("home-panel-view", "today");
    vi.mocked(getStageCoaching).mockRejectedValueOnce(new Error("boom"));
    render(<PrioritiesPanel logs={[mealLog()]} goals={DEFAULT_GOALS} weekSplit={DEFAULT_WEEK_SPLIT} workouts={[]} />);
    await waitFor(() => expect(screen.queryByText(/Coaching…/)).toBeNull());
  });

  it("shows 'Logged so far today' without a calorie ceiling", () => {
    localStorage.setItem("home-panel-view", "week");
    const goals = { ...DEFAULT_GOALS, calories: { min: 0, max: 0 } };
    render(<PrioritiesPanel logs={[mealLog()]} goals={goals} weekSplit={DEFAULT_WEEK_SPLIT} workouts={[]} />);
    expect(screen.getByText(/Logged so far today/)).toBeTruthy();
  });

  it("shows over-ceiling today in the week view", () => {
    localStorage.setItem("home-panel-view", "week");
    const goals = { ...DEFAULT_GOALS, calories: { min: 0, max: 200 } };
    render(<PrioritiesPanel logs={[mealLog({ calories: 620 })]} goals={goals} weekSplit={DEFAULT_WEEK_SPLIT} workouts={[]} />);
    expect(screen.getByText(/kcal over today/)).toBeTruthy();
  });
});

describe("PrioritiesSkeleton", () => {
  it("renders a skeleton", () => {
    const { container } = render(<PrioritiesSkeleton />);
    expect(container.innerHTML.length).toBeGreaterThan(0);
  });
});

describe("CoachWidget interaction", () => {
  it("answers a quick prompt", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ headline: "Grab protein", advice: "Eat chicken.", remaining: { calories: 100, protein_g: 50 }, timeOfDay: "evening" }) })));
    render(<CoachWidget />);
    fireEvent.click(screen.getByText(/feeling peckish/i));
    expect(await screen.findByText("Grab protein")).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it("shows the server error message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, json: async () => ({ error: "nope" }) })));
    render(<CoachWidget />);
    fireEvent.click(screen.getByText(/feeling peckish/i));
    expect(await screen.findByText("nope")).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it("shows a network error when fetch rejects", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("net"); }));
    render(<CoachWidget />);
    fireEvent.click(screen.getByText(/feeling peckish/i));
    expect(await screen.findByText(/Network error/)).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it("asks via the Enter key and the button, ignoring an empty prompt", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ headline: "H", advice: "A", remaining: { calories: 0, protein_g: 0 }, timeOfDay: "morning" }) }));
    vi.stubGlobal("fetch", fetchMock);
    render(<CoachWidget />);
    const input = screen.getByPlaceholderText(/peckish/);

    // Empty Enter is a no-op (the ask guard).
    fireEvent.keyDown(input, { key: "Enter" });
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "what next" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    fireEvent.change(input, { target: { value: "again" } });
    fireEvent.click(screen.getByLabelText("Ask the coach"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    vi.unstubAllGlobals();
  });
});
describe("PrioritiesPanel under the weekday/weekend split", () => {
  const ON = { ...DEFAULT_WEEK_SPLIT, enabled: true };

  beforeEach(() => {
    localStorage.clear();
  });

  it("shows no plan badge when the split is off", () => {
    localStorage.setItem("home-panel-view", "today");
    render(
      <PrioritiesPanel
        logs={[mealLog()]}
        goals={DEFAULT_GOALS}
        weekSplit={DEFAULT_WEEK_SPLIT}
        workouts={[]}
      />,
    );
    expect(screen.queryByText(/strict|relaxed/)).toBeNull();
  });

  it("badges today with the half of the week it belongs to", () => {
    localStorage.setItem("home-panel-view", "today");
    render(
      <PrioritiesPanel logs={[mealLog()]} goals={DEFAULT_GOALS} weekSplit={ON} workouts={[]} />,
    );
    // Whichever day the suite runs on, exactly one verdict must be shown.
    const badges = screen.getAllByText(/^(Weekday · strict|Weekend · relaxed|Friday · (strict|relaxed))$/);
    expect(badges).toHaveLength(1);
  });

  it("judges today's ring against the split target, not the base", () => {
    localStorage.setItem("home-panel-view", "today");
    // 2,150 kcal: inside the 2,200 base ceiling, outside the 2,081 weekday one.
    render(
      <PrioritiesPanel
        logs={[mealLog({ calories: 2150 })]}
        goals={DEFAULT_GOALS}
        weekSplit={ON}
        workouts={[]}
      />,
    );
    const isWeekday = screen.queryByText("Weekday · strict") !== null;
    if (isWeekday) {
      expect(screen.getByText("69 kcal over")).toBeTruthy();
    } else {
      // A weekend/relaxed Friday band tops out at 2,497, so 2,150 is in range.
      expect(screen.queryByText(/kcal over/)).toBeNull();
    }
  });

  it("badges the week view's today strip too", () => {
    localStorage.setItem("home-panel-view", "week");
    render(
      <PrioritiesPanel logs={[mealLog()]} goals={DEFAULT_GOALS} weekSplit={ON} workouts={[]} />,
    );
    const badges = screen.getAllByText(/^(Weekday · strict|Weekend · relaxed|Friday · (strict|relaxed))$/);
    expect(badges).toHaveLength(1);
  });
});
