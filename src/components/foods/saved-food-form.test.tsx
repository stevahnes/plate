// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";

vi.mock("@/app/actions/saved-foods", () => ({
  createSavedFood: vi.fn().mockResolvedValue({ ok: true }),
  recordSavedFoodUsage: vi.fn().mockResolvedValue(undefined),
}));

import { SavedFoodForm } from "./saved-food-form";

describe("SavedFoodForm", () => {
  it("renders the form", () => {
    const { container } = render(<SavedFoodForm />);
    expect(container.innerHTML.length).toBeGreaterThan(0);
  });
});