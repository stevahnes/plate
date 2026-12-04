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
});