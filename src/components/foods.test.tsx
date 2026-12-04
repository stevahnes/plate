// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/app/actions/saved-foods", () => ({
  removeSavedFood: vi.fn().mockResolvedValue({ ok: true }),
}));

import { DeleteFoodButton } from "./foods/delete-food-button";
import { removeSavedFood } from "@/app/actions/saved-foods";

describe("DeleteFoodButton", () => {
  it("asks for confirmation and deletes", () => {
    vi.stubGlobal("confirm", vi.fn(() => true));
    render(<DeleteFoodButton id="f1" />);
    fireEvent.click(screen.getByLabelText("Delete saved food"));
    expect(removeSavedFood).toHaveBeenCalledWith("f1");
    vi.unstubAllGlobals();
  });

  it("does nothing when the confirmation is cancelled", () => {
    vi.stubGlobal("confirm", vi.fn(() => false));
    render(<DeleteFoodButton id="f1" />);
    fireEvent.click(screen.getByLabelText("Delete saved food"));
    expect(removeSavedFood).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("alerts when the delete returns an error", async () => {
    vi.stubGlobal("confirm", vi.fn(() => true));
    const alert = vi.fn();
    vi.stubGlobal("alert", alert);
    vi.mocked(removeSavedFood).mockResolvedValueOnce({ ok: false, error: "locked" });
    render(<DeleteFoodButton id="f1" />);
    fireEvent.click(screen.getByLabelText("Delete saved food"));
    await vi.waitFor(() => expect(alert).toHaveBeenCalledWith("locked"));
    vi.unstubAllGlobals();
  });

  it("alerts when the delete throws", async () => {
    vi.stubGlobal("confirm", vi.fn(() => true));
    const alert = vi.fn();
    vi.stubGlobal("alert", alert);
    vi.mocked(removeSavedFood).mockRejectedValueOnce(new Error("boom"));
    render(<DeleteFoodButton id="f1" />);
    fireEvent.click(screen.getByLabelText("Delete saved food"));
    await vi.waitFor(() => expect(alert).toHaveBeenCalledWith("boom"));
    vi.unstubAllGlobals();
  });
});