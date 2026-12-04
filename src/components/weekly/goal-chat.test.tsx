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

describe("GoalChat edge branches", () => {
  const input = () => screen.getByPlaceholderText(/Raise my protein goal/);

  it("shows 'Qualitative focus' for a none focus with no label", () => {
    render(<GoalChat goals={DEFAULT_GOALS} currentFocus={{ type: "none", target: 0, direction: "around", unit: "", label: "" }} />);
    fireEvent.click(screen.getByText("Adjust my goal with AI"));
    expect(screen.getByText(/Qualitative focus/)).toBeTruthy();
  });

  it("ignores an empty send via Enter", () => {
    render(<GoalChat goals={DEFAULT_GOALS} currentFocus={focus} />);
    fireEvent.click(screen.getByText("Adjust my goal with AI"));
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(discussGoal).not.toHaveBeenCalled();
  });

  it("sends via Enter", async () => {
    vi.mocked(discussGoal).mockResolvedValueOnce({
      ok: true, reply: "hi",
      change: { has_change: false, summary: "", focus_metric: null, goals: null },
    });
    render(<GoalChat goals={DEFAULT_GOALS} currentFocus={focus} />);
    fireEvent.click(screen.getByText("Adjust my goal with AI"));
    fireEvent.change(input(), { target: { value: "raise protein" } });
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(await screen.findByText("hi")).toBeTruthy();
  });

  it("shows an error when the coach call fails", async () => {
    vi.mocked(discussGoal).mockResolvedValueOnce({ ok: false, error: "down" });
    render(<GoalChat goals={DEFAULT_GOALS} currentFocus={focus} />);
    fireEvent.click(screen.getByText("Adjust my goal with AI"));
    fireEvent.change(input(), { target: { value: "hi" } });
    fireEvent.click(screen.getByLabelText("Send to the coach"));
    expect(await screen.findByText("down")).toBeTruthy();
  });

  it("surfaces a thrown coach error", async () => {
    vi.mocked(discussGoal).mockRejectedValueOnce(new Error("boom"));
    render(<GoalChat goals={DEFAULT_GOALS} currentFocus={focus} />);
    fireEvent.click(screen.getByText("Adjust my goal with AI"));
    fireEvent.change(input(), { target: { value: "hi" } });
    fireEvent.click(screen.getByLabelText("Send to the coach"));
    expect(await screen.findByText("boom")).toBeTruthy();
  });

  it("shows an error when applying fails", async () => {
    vi.mocked(discussGoal).mockResolvedValueOnce({
      ok: true, reply: "Sure",
      change: { has_change: true, summary: "", focus_metric: { type: "protein_daily_avg", target: 150, direction: "at_least", unit: "g", label: "Avg protein" }, goals: null },
    });
    vi.mocked(applyPlanChange).mockResolvedValueOnce({ ok: false, error: "nope" } as never);
    render(<GoalChat goals={DEFAULT_GOALS} currentFocus={focus} />);
    fireEvent.click(screen.getByText("Adjust my goal with AI"));
    fireEvent.change(input(), { target: { value: "hi" } });
    fireEvent.click(screen.getByLabelText("Send to the coach"));
    fireEvent.click(await screen.findByText("Apply this change"));
    expect(await screen.findByText("nope")).toBeTruthy();
  });

  it("surfaces a thrown apply error", async () => {
    vi.mocked(discussGoal).mockResolvedValueOnce({
      ok: true, reply: "Sure",
      change: { has_change: true, summary: "", focus_metric: { type: "protein_daily_avg", target: 150, direction: "at_least", unit: "g", label: "Avg protein" }, goals: null },
    });
    vi.mocked(applyPlanChange).mockRejectedValueOnce(new Error("boom"));
    render(<GoalChat goals={DEFAULT_GOALS} currentFocus={focus} />);
    fireEvent.click(screen.getByText("Adjust my goal with AI"));
    fireEvent.change(input(), { target: { value: "hi" } });
    fireEvent.click(screen.getByLabelText("Send to the coach"));
    fireEvent.click(await screen.findByText("Apply this change"));
    expect(await screen.findByText("boom")).toBeTruthy();
  });

  it("lists the changed goal ranges when goals change", async () => {
    vi.mocked(discussGoal).mockResolvedValueOnce({
      ok: true, reply: "Sure",
      change: {
        has_change: true, summary: "", focus_metric: null,
        goals: {
          calories: DEFAULT_GOALS.calories,
          protein_g: { min: 160, max: 0 },
          carbs_g: DEFAULT_GOALS.carbs_g,
          fats_g: DEFAULT_GOALS.fats_g,
          cholesterol_mg: DEFAULT_GOALS.cholesterol_mg,
          fibre_g: DEFAULT_GOALS.fibre_g,
        },
      },
    });
    render(<GoalChat goals={DEFAULT_GOALS} currentFocus={focus} />);
    fireEvent.click(screen.getByText("Adjust my goal with AI"));
    fireEvent.change(input(), { target: { value: "hi" } });
    fireEvent.click(screen.getByLabelText("Send to the coach"));
    expect(await screen.findByText("Apply this change")).toBeTruthy();
    expect(screen.getByText(/Protein:/)).toBeTruthy();
    expect(screen.getByText(/≥ 160/)).toBeTruthy();
  });
});