// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/app/actions/plan", () => ({
  discussGoal: vi.fn(),
  applyPlanChange: vi.fn().mockResolvedValue({ ok: true }),
}));
vi.mock("@/components/coach-feedback", () => ({ CoachFeedbackControls: () => null }));
vi.mock("@/components/markdown", () => ({ Markdown: (p: { children?: unknown }) => p.children ?? null }));

import { GoalChat } from "./goal-chat";
import { discussGoal, applyPlanChange } from "@/app/actions/plan";
import { DEFAULT_GOALS } from "@/lib/types";

const focus = { type: "protein_daily_avg" as const, target: 140, direction: "at_least" as const, unit: "g", label: "Avg protein" };

describe("GoalChat", () => {
  it("renders the collapsed header and opens", () => {
    render(<GoalChat goals={DEFAULT_GOALS} currentFocus={focus} />);
    expect(screen.getByText("Adjust my goal with AI")).toBeTruthy();
    fireEvent.click(screen.getByText("Adjust my goal with AI"));
    expect(screen.getByText(/Discuss your weekly focus/)).toBeTruthy();
  });

  it("sends a message, shows the coach reply, and applies a proposed change", async () => {
    vi.mocked(discussGoal).mockResolvedValueOnce({
      ok: true,
      reply: "Sure, let's raise protein to 150 g.",
      change: {
        has_change: true,
        summary: "Track protein daily",
        focus_metric: { type: "protein_daily_avg", target: 150, direction: "at_least", unit: "g", label: "Avg protein" },
        goals: null,
      },
    });
    render(<GoalChat goals={DEFAULT_GOALS} currentFocus={focus} />);
    fireEvent.click(screen.getByText("Adjust my goal with AI"));
    fireEvent.change(screen.getByPlaceholderText(/Raise my protein goal/), { target: { value: "raise protein to 150" } });
    fireEvent.click(screen.getByLabelText("Send to the coach"));

    expect(await screen.findByText(/Sure, let's raise protein/)).toBeTruthy();
    expect(await screen.findByText("Apply this change")).toBeTruthy();

    fireEvent.click(screen.getByText("Apply this change"));
    expect(await screen.findByText("Plan updated.")).toBeTruthy();
    expect(applyPlanChange).toHaveBeenCalled();
  });
});