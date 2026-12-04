// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/app/actions/goals", () => ({ saveGoals: vi.fn().mockResolvedValue({ ok: true }) }));

import { GoalsForm } from "./goals/goals-form";
import { saveGoals } from "@/app/actions/goals";
import { DEFAULT_GOALS } from "@/lib/types";

describe("GoalsForm", () => {
  it("renders a row per macro", () => {
    render(<GoalsForm initial={DEFAULT_GOALS} disabled={false} />);
    expect(screen.getByText("Calories")).toBeTruthy();
    expect(screen.getByText("Protein")).toBeTruthy();
    expect(screen.getByText("Fibre")).toBeTruthy();
  });

  it("renders read-only without a save button", () => {
    render(<GoalsForm initial={DEFAULT_GOALS} disabled={false} readOnly={true} />);
    expect(screen.queryByText(/Save/)).toBeNull();
  });

  it("saves goals", async () => {
    render(<GoalsForm initial={DEFAULT_GOALS} disabled={false} />);
    fireEvent.click(screen.getByText("Save goals"));
    await waitFor(() => expect(saveGoals).toHaveBeenCalled());
    expect(await screen.findByText("Saved!")).toBeTruthy();
  });

  it("flags a floor above its ceiling", () => {
    const { container } = render(<GoalsForm initial={DEFAULT_GOALS} disabled={false} />);
    fireEvent.change(container.querySelector("#protein_g_max") as HTMLInputElement, { target: { value: "200" } });
    fireEvent.change(container.querySelector("#protein_g_min") as HTMLInputElement, { target: { value: "300" } });
    expect(screen.getByText("Floor is above the ceiling.")).toBeTruthy();
  });

  it("blocks submission when ranges are invalid", () => {
    const { container } = render(<GoalsForm initial={DEFAULT_GOALS} disabled={false} />);
    fireEvent.change(container.querySelector("#protein_g_max") as HTMLInputElement, { target: { value: "200" } });
    fireEvent.change(container.querySelector("#protein_g_min") as HTMLInputElement, { target: { value: "300" } });

    fireEvent.submit(container.querySelector("form") as HTMLFormElement);

    expect(screen.getByText("Fix the highlighted ranges before saving.")).toBeTruthy();
    expect(saveGoals).not.toHaveBeenCalled();
  });

  it("clears the saved confirmation when editing", async () => {
    const { container } = render(<GoalsForm initial={DEFAULT_GOALS} disabled={false} />);
    fireEvent.click(screen.getByText("Save goals"));
    await screen.findByText("Saved!");

    fireEvent.change(container.querySelector("#protein_g_min") as HTMLInputElement, { target: { value: "150" } });
    expect(screen.queryByText("Saved!")).toBeNull();
  });

  it("surfaces a save failure", async () => {
    vi.mocked(saveGoals).mockResolvedValueOnce({ ok: false, error: "nope" } as never);
    render(<GoalsForm initial={DEFAULT_GOALS} disabled={false} />);
    fireEvent.click(screen.getByText("Save goals"));
    expect(await screen.findByText("nope")).toBeTruthy();
  });

  it("surfaces a thrown save error", async () => {
    vi.mocked(saveGoals).mockRejectedValueOnce(new Error("boom"));
    render(<GoalsForm initial={DEFAULT_GOALS} disabled={false} />);
    fireEvent.click(screen.getByText("Save goals"));
    expect(await screen.findByText("boom")).toBeTruthy();
  });
});