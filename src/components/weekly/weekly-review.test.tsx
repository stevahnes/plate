// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/app/actions/weekly", () => ({ generateWeeklyReview: vi.fn() }));
vi.mock("@/app/actions/goals", () => ({ saveGoals: vi.fn().mockResolvedValue({ ok: true }) }));
vi.mock("@/app/actions/feedback", () => ({ logCoachFeedback: vi.fn() }));
vi.mock("@/components/weekly/goal-chat", () => ({ GoalChat: () => null }));
vi.mock("@/components/markdown", () => ({ Markdown: (p: { children?: unknown }) => p.children ?? null }));

import { ReviewSkeleton, WeeklyReviewView } from "./weekly-review";
import { generateWeeklyReview } from "@/app/actions/weekly";
import { saveGoals } from "@/app/actions/goals";
import { completedWeekStart } from "@/lib/weekly";
import { DEFAULT_GOALS, type WeeklyReview } from "@/lib/types";

const COMPLETED_WEEK = completedWeekStart(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone);

function makeReview(overrides: Partial<WeeklyReview> = {}): WeeklyReview {
  return {
    id: "r1", week_start: COMPLETED_WEEK, generated_at: "2026-12-01", model: "gpt",
    headline: "Solid week",
    snippets: [{ label: "Avg calories", value: "1,900 kcal", delta: "↓ 113", status: "good" }],
    wins: ["kept protein up"], watch_outs: [{ item: "BBQ", note: "900 kcal" }], note: "Fibre was light.",
    body_markdown: "", focus_headline: "Keep protein up", focus_detail: "140g daily",
    focus_metric: { type: "protein_daily_avg", target: 140, direction: "at_least", unit: "g", label: "Avg protein" },
    proposed_goals: null, goals_rationale: "",
    stats: {
      week_start: "2026-11-30", week_end: "2026-12-06", days: [
        { date: "2026-11-30", label: "Mon", logged: true, calories: 1900, protein_g: 140, carbs_g: 200, fats_g: 60, cholesterol_mg: 250, fibre_g: 30 },
        { date: "2026-12-01", label: "Tue", logged: false, calories: 0, protein_g: 0, carbs_g: 0, fats_g: 0, cholesterol_mg: 0, fibre_g: 0 },
      ],
      averages: { calories: 1900, protein_g: 140, carbs_g: 200, fats_g: 60, cholesterol_mg: 250, fibre_g: 30 },
      totals: { calories: 1900, protein_g: 140, carbs_g: 200, fats_g: 60, cholesterol_mg: 250, fibre_g: 30 },
      loggedDays: 1, daysOverCalorieCeiling: 0,
    },
    ...overrides,
  };
}

describe("WeeklyReviewView", () => {
  it("renders a full review (headline, snippets, focus, recap, daily table)", () => {
    render(
      <WeeklyReviewView reviews={[makeReview()]} goals={DEFAULT_GOALS} isEditor={true} aiConfigured={false} activeFocus={null} />,
    );
    expect(screen.getByText("Solid week")).toBeTruthy();
    expect(screen.getByText("Keep protein up")).toBeTruthy();
    expect(screen.getByText("kept protein up")).toBeTruthy();
    expect(screen.getByText("Daily breakdown")).toBeTruthy();
  });

  it("renders the recap markdown fallback when there's no structured data", () => {
    render(
      <WeeklyReviewView
        reviews={[makeReview({ wins: [], watch_outs: [], note: "", body_markdown: "Old recap text" })]}
        goals={DEFAULT_GOALS} isEditor={true} aiConfigured={false} activeFocus={null}
      />,
    );
    expect(screen.getByText("Old recap text")).toBeTruthy();
  });

  it("applies proposed goals", async () => {
    const proposed = { ...DEFAULT_GOALS, protein_g: { min: 150, max: 0 } };
    render(
      <WeeklyReviewView
        reviews={[makeReview({ proposed_goals: proposed, goals_rationale: "More protein" })]}
        goals={DEFAULT_GOALS} isEditor={true} aiConfigured={false} activeFocus={null}
      />,
    );
    expect(await screen.findByText("Apply these targets")).toBeTruthy();
    fireEvent.click(screen.getByText("Apply these targets"));
    expect(await screen.findByText("Goals updated")).toBeTruthy();
    expect(saveGoals).toHaveBeenCalledWith(expect.objectContaining({ protein_g: { min: 150, max: 0 } }));
  });

  it("shows the no-data state when the week has no meals", async () => {
    vi.mocked(generateWeeklyReview).mockResolvedValueOnce({ ok: false, reason: "no_data" } as never);
    render(
      <WeeklyReviewView reviews={[]} goals={DEFAULT_GOALS} isEditor={true} aiConfigured={true} activeFocus={null} />,
    );
    expect(await screen.findByText("Nothing logged that week")).toBeTruthy();
  });

  it("shows 'AI isn't configured' when applicable", () => {
    render(
      <WeeklyReviewView reviews={[]} goals={DEFAULT_GOALS} isEditor={true} aiConfigured={false} activeFocus={null} />,
    );
    expect(screen.getByText(/AI isn't configured/)).toBeTruthy();
  });

  it("shows the read-only empty state for non-editors", () => {
    render(
      <WeeklyReviewView reviews={[]} goals={DEFAULT_GOALS} isEditor={false} aiConfigured={true} activeFocus={null} />,
    );
    expect(screen.getByText(/ask an editor/i)).toBeTruthy();
  });
});

describe("ReviewSkeleton", () => {
  it("renders skeleton placeholders", () => {
    const { container } = render(<ReviewSkeleton />);
    expect(container.querySelectorAll("div").length).toBeGreaterThan(0);
  });
});