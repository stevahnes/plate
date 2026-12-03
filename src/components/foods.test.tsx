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
});