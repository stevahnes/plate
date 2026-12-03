// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/app/actions/workouts", () => ({ logWorkout: vi.fn().mockResolvedValue({ ok: true }) }));
vi.mock("@/app/actions/coach", () => ({ getStageCoaching: vi.fn().mockResolvedValue({ ok: false, error: "x" }) }));
vi.mock("@/components/dashboard/log-workout", () => ({
  LogWorkout: () => <div data-testid="log-workout" />,
}));

import { CoachWidget } from "./dashboard/coach-widget";
import { WeeklyFocusWidget } from "./dashboard/weekly-focus-widget";
import { PrioritiesPanel } from "./dashboard/priorities-panel";
import { DEFAULT_GOALS, type WeeklyReview } from "@/lib/types";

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

describe("PrioritiesPanel", () => {
  it("renders with no meals logged today", () => {
    localStorage.setItem("home-panel-view", "today");
    render(<PrioritiesPanel logs={[]} goals={DEFAULT_GOALS} workouts={[]} />);
    expect(screen.getByText(/Nothing logged yet today/)).toBeTruthy();
  });

  it("renders the 'This week' pacing view", () => {
    localStorage.setItem("home-panel-view", "week");
    const { container } = render(<PrioritiesPanel logs={[]} goals={DEFAULT_GOALS} workouts={[]} />);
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
});