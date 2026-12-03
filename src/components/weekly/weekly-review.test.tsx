// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";

vi.mock("@/app/actions/weekly", () => ({ generateWeeklyReview: vi.fn() }));
vi.mock("@/app/actions/goals", () => ({ saveGoals: vi.fn() }));
vi.mock("@/app/actions/feedback", () => ({ logCoachFeedback: vi.fn() }));
vi.mock("@/components/weekly/goal-chat", () => ({ GoalChat: () => null }));

import { ReviewSkeleton, WeeklyReviewView } from "./weekly-review";
import { DEFAULT_GOALS, type WeeklyReview } from "@/lib/types";

const review: WeeklyReview = {
  id: "r1", week_start: "2026-11-30", generated_at: "2026-12-01", model: "gpt",
  headline: "Solid week", snippets: [{ label: "Avg calories", value: "1,900 kcal", delta: "", status: "neutral" }],
  wins: ["kept protein up"], watch_outs: [{ item: "BBQ", note: "900 kcal" }], note: "",
  body_markdown: "", focus_headline: "Keep protein up", focus_detail: "140g daily",
  focus_metric: { type: "protein_daily_avg", target: 140, direction: "at_least", unit: "g", label: "Avg protein" },
  proposed_goals: null, goals_rationale: "",
  stats: {
    week_start: "2026-11-30", week_end: "2026-12-06", days: [],
    averages: { calories: 0, protein_g: 0, carbs_g: 0, fats_g: 0, cholesterol_mg: 0, fibre_g: 0 },
    totals: { calories: 0, protein_g: 0, carbs_g: 0, fats_g: 0, cholesterol_mg: 0, fibre_g: 0 },
    loggedDays: 1, daysOverCalorieCeiling: 0,
  },
};

describe("WeeklyReviewView", () => {
  it("renders with a review", () => {
    const { container } = render(
      <WeeklyReviewView reviews={[review]} goals={DEFAULT_GOALS} isEditor={true} aiConfigured={false} activeFocus={null} />,
    );
    expect(container.innerHTML.length).toBeGreaterThan(0);
  });

  it("renders the empty state", () => {
    const { container } = render(
      <WeeklyReviewView reviews={[]} goals={DEFAULT_GOALS} isEditor={true} aiConfigured={true} activeFocus={null} />,
    );
    expect(container.innerHTML.length).toBeGreaterThan(0);
  });
});

describe("ReviewSkeleton", () => {
  it("renders skeleton placeholders", () => {
    const { container } = render(<ReviewSkeleton />);
    expect(container.innerHTML.length).toBeGreaterThan(0);
  });
});