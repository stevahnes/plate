// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/app/actions/feedback", () => ({
  logCoachFeedback: vi.fn().mockResolvedValue({ ok: true }),
}));

import { CoachFeedbackControls } from "./coach-feedback";
import { logCoachFeedback } from "@/app/actions/feedback";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe("CoachFeedbackControls", () => {
  it("shows the prompt initially", () => {
    render(<CoachFeedbackControls source="coach" suggestion="Eat protein" feedbackKey="k1" />);
    expect(screen.getByText("Helpful?")).toBeTruthy();
  });

  it("submits a thumbs-up and thanks the user", async () => {
    render(<CoachFeedbackControls source="coach" suggestion="Eat protein" feedbackKey="k1" />);
    fireEvent.click(screen.getByLabelText("Helpful"));
    expect(logCoachFeedback).toHaveBeenCalledWith(
      expect.objectContaining({ source: "coach", rating: "up", suggestion: "Eat protein" }),
    );
    expect(await screen.findByText(/Thanks for the feedback/)).toBeTruthy();
  });

  it("does not re-prompt on a remount for an already-rated suggestion", async () => {
    const first = render(
      <CoachFeedbackControls source="coach" suggestion="Eat protein" feedbackKey="k1" />,
    );
    fireEvent.click(first.getByLabelText("Helpful"));
    await first.findByText(/Thanks for the feedback/);
    first.unmount();

    render(<CoachFeedbackControls source="coach" suggestion="Eat protein" feedbackKey="k1" />);
    expect(await screen.findByText(/Thanks for the feedback/)).toBeTruthy();
    expect(screen.queryByText("Helpful?")).toBeNull();
  });
});