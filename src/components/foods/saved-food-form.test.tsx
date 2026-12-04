// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/app/actions/saved-foods", () => ({
  createSavedFood: vi.fn().mockResolvedValue({ ok: true }),
  recordSavedFoodUsage: vi.fn().mockResolvedValue(undefined),
}));

import { SavedFoodForm } from "./saved-food-form";
import { createSavedFood } from "@/app/actions/saved-foods";

describe("SavedFoodForm", () => {
  it("renders the form", () => {
    const { container } = render(<SavedFoodForm />);
    expect(container.innerHTML.length).toBeGreaterThan(0);
  });

  it("submits and calls createSavedFood", async () => {
    render(<SavedFoodForm />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Rice" } });
    fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "g" } });
    fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "100" } });
    fireEvent.click(screen.getByText("Add food"));
    await waitFor(() => expect(createSavedFood).toHaveBeenCalledWith(expect.objectContaining({ name: "Rice" })));
  });

  it("edits meal type, location, and macros", () => {
    render(<SavedFoodForm />);
    fireEvent.change(screen.getByLabelText("Meal type"), { target: { value: "Lunch" } });
    fireEvent.change(screen.getByLabelText("Location (optional)"), { target: { value: "Home" } });
    fireEvent.change(screen.getByLabelText(/Calories/), { target: { value: "420" } });
    expect(screen.getByLabelText("Meal type")).toHaveValue("Lunch");
    expect(screen.getByLabelText("Location (optional)")).toHaveValue("Home");
    expect(screen.getByLabelText(/Calories/)).toHaveValue(420);
  });

  it("clears the saved confirmation when editing macros", async () => {
    render(<SavedFoodForm />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Rice" } });
    fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "g" } });
    fireEvent.click(screen.getByText("Add food"));
    await screen.findByText("Saved!");

    fireEvent.change(screen.getByLabelText(/Calories/), { target: { value: "420" } });
    expect(screen.queryByText("Saved!")).toBeNull();
  });

  it("surfaces a save failure", async () => {
    vi.mocked(createSavedFood).mockResolvedValueOnce({ ok: false, error: "nope" } as never);
    render(<SavedFoodForm />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Rice" } });
    fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "g" } });
    fireEvent.click(screen.getByText("Add food"));
    expect(await screen.findByText("nope")).toBeTruthy();
  });

  it("surfaces a thrown save error", async () => {
    vi.mocked(createSavedFood).mockRejectedValueOnce(new Error("boom"));
    render(<SavedFoodForm />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Rice" } });
    fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "g" } });
    fireEvent.click(screen.getByText("Add food"));
    expect(await screen.findByText("boom")).toBeTruthy();
  });
});