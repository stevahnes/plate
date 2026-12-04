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
});