// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/app/actions/workouts", () => ({ logWorkout: vi.fn().mockResolvedValue({ ok: true }) }));

import { LogWorkout } from "./log-workout";
import { logWorkout } from "@/app/actions/workouts";
import type { Workout } from "@/lib/types";

const workout: Workout = {
  id: "w1", timestamp: new Date().toISOString(), date: "2026-12-03", type: "Run", note: "10k",
};

describe("LogWorkout", () => {
  it("renders with workouts logged", () => {
    const { container } = render(<LogWorkout todaysWorkouts={[workout]} />);
    expect(container.innerHTML.length).toBeGreaterThan(0);
  });

  it("renders with none logged", () => {
    const { container } = render(<LogWorkout todaysWorkouts={[]} />);
    expect(container.innerHTML.length).toBeGreaterThan(0);
  });

  it("logs a workout type on click", async () => {
    render(<LogWorkout todaysWorkouts={[]} />);
    fireEvent.click(screen.getByText("Log workout"));
    fireEvent.click(screen.getByText("Run"));
    await waitFor(() => expect(logWorkout).toHaveBeenCalledWith({ type: "Run", note: undefined }));
  });

  it("includes the note when logging", async () => {
    render(<LogWorkout todaysWorkouts={[]} />);
    fireEvent.click(screen.getByText("Log workout"));
    fireEvent.change(screen.getByPlaceholderText(/Optional note/), { target: { value: "10k easy" } });
    fireEvent.click(screen.getByText("Run"));
    await waitFor(() => expect(logWorkout).toHaveBeenCalledWith({ type: "Run", note: "10k easy" }));
  });

  it("shows an error when logging fails", async () => {
    vi.mocked(logWorkout).mockResolvedValueOnce({ ok: false, error: "nope" } as never);
    render(<LogWorkout todaysWorkouts={[]} />);
    fireEvent.click(screen.getByText("Log workout"));
    fireEvent.click(screen.getByText("Run"));
    expect(await screen.findByText("nope")).toBeTruthy();
  });

  it("surfaces a thrown error", async () => {
    vi.mocked(logWorkout).mockRejectedValueOnce(new Error("boom"));
    render(<LogWorkout todaysWorkouts={[]} />);
    fireEvent.click(screen.getByText("Log workout"));
    fireEvent.click(screen.getByText("Run"));
    expect(await screen.findByText("boom")).toBeTruthy();
  });
});