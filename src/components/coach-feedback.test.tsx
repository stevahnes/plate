// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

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

  it("shows a save error", async () => {
    vi.mocked(logCoachFeedback).mockResolvedValueOnce({ ok: false, error: "nope" } as never);
    render(<CoachFeedbackControls source="coach" suggestion="x" feedbackKey="k1" />);
    fireEvent.click(screen.getByLabelText("Helpful"));
    expect(await screen.findByText("nope")).toBeTruthy();
  });

  it("surfaces a thrown error", async () => {
    vi.mocked(logCoachFeedback).mockRejectedValueOnce(new Error("boom"));
    render(<CoachFeedbackControls source="coach" suggestion="x" feedbackKey="k1" />);
    fireEvent.click(screen.getByLabelText("Helpful"));
    expect(await screen.findByText("boom")).toBeTruthy();
  });

  it("toggles the reason box and submits a thumbs-down with a reason", async () => {
    render(<CoachFeedbackControls source="coach" suggestion="x" feedbackKey="k1" />);
    fireEvent.click(screen.getByLabelText("Not helpful"));
    fireEvent.change(screen.getByPlaceholderText(/What was off/), { target: { value: "wrong food" } });
    fireEvent.click(screen.getByText("Send"));
    await waitFor(() =>
      expect(logCoachFeedback).toHaveBeenCalledWith(
        expect.objectContaining({ rating: "down", reason: "wrong food" }),
      ),
    );
  });

  it("submits a thumbs-down via Enter", async () => {
    render(<CoachFeedbackControls source="coach" suggestion="x" feedbackKey="k1" />);
    fireEvent.click(screen.getByLabelText("Not helpful"));
    const reason = screen.getByPlaceholderText(/What was off/);
    fireEvent.change(reason, { target: { value: "why" } });
    fireEvent.keyDown(reason, { key: "Enter" });
    await waitFor(() =>
      expect(logCoachFeedback).toHaveBeenCalledWith(
        expect.objectContaining({ rating: "down", reason: "why" }),
      ),
    );
  });

  it("ignores corrupt stored ratings", () => {
    localStorage.setItem("rated-ai-feedback", "not-json");
    render(<CoachFeedbackControls source="coach" suggestion="x" feedbackKey="k1" />);
    expect(screen.getByText("Helpful?")).toBeTruthy();
  });
});