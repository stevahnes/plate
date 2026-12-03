// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/image", () => ({ fileToResizedDataUrl: vi.fn(async () => "data:image/jpeg;base64,x") }));
vi.mock("@/app/actions/meals", () => ({
  analyzeMealImage: vi.fn(),
  refineMealAnalysis: vi.fn(),
  saveLog: vi.fn().mockResolvedValue({ ok: true }),
}));
vi.mock("@/app/actions/saved-foods", () => ({
  createSavedFood: vi.fn().mockResolvedValue({ ok: true }),
  recordSavedFoodUsage: vi.fn().mockResolvedValue(undefined),
}));

import { MealLogger } from "./meal-logger";
import { analyzeMealImage, saveLog } from "@/app/actions/meals";
import type { SavedFood } from "@/lib/types";

const analysis = {
  meal_type: "Lunch", description: "Chicken salad", food_name: "Chicken Salad",
  calories: 500, protein_g: 30, carbs_g: 40, fats_g: 20, cholesterol_mg: 50, fibre_g: 5,
};

const food: SavedFood = {
  id: "f1", name: "Rice", meal_type: "Lunch", location: "", serving_unit: "g", serving_size: 100,
  calories: 130, protein_g: 2, carbs_g: 28, fats_g: 0, cholesterol_mg: 0, fibre_g: 1,
  usage_count: 3, last_used_at: "", created_at: "",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(saveLog).mockResolvedValue({ ok: true });
});

describe("MealLogger input phase", () => {
  it("renders the photo input with an AI-disabled notice", () => {
    const { container } = render(<MealLogger aiEnabled={false} savedFoods={[]} returnTo="/log" />);
    expect(container.textContent).toContain("AI analysis is disabled");
  });

  it("switches to the Frequent tab and shows the empty state", () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    fireEvent.click(screen.getByText("Frequent"));
    expect(screen.getByText(/No saved foods yet/)).toBeTruthy();
  });

  it("shows an error when analyzing with no input", () => {
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    fireEvent.click(screen.getByText("Analyze with AI"));
    expect(screen.getByText(/Add at least one photo or a short description/)).toBeTruthy();
  });
});

describe("MealLogger frequent flow", () => {
  it("picks a food, enters an amount, and saves", async () => {
    render(<MealLogger aiEnabled={false} savedFoods={[food]} returnTo="/log" />);
    fireEvent.click(screen.getByText("Frequent"));
    fireEvent.click(screen.getByText("Rice"));
    expect(await screen.findByText(/Amount \(g\)/)).toBeTruthy();

    fireEvent.click(screen.getByText("Continue"));
    expect(await screen.findByText("Save meal")).toBeTruthy();

    fireEvent.click(screen.getByText("Save meal"));
    await waitFor(() => expect(saveLog).toHaveBeenCalledWith(expect.objectContaining({ description: "Rice" })));
  });
});

describe("MealLogger AI flow", () => {
  it("analyzes and reaches the confirm screen", async () => {
    vi.mocked(analyzeMealImage).mockResolvedValueOnce({ ok: true, data: analysis } as never);
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    fireEvent.change(screen.getByLabelText(/Notes \(optional\)/), { target: { value: "chicken salad" } });
    fireEvent.click(screen.getByText("Analyze with AI"));
    expect(await screen.findByText("Save meal")).toBeTruthy();
  });

  it("returns to input when analysis fails", async () => {
    vi.mocked(analyzeMealImage).mockResolvedValueOnce({ ok: false, error: "AI down" } as never);
    render(<MealLogger aiEnabled={true} savedFoods={[]} returnTo="/log" />);
    fireEvent.change(screen.getByLabelText(/Notes \(optional\)/), { target: { value: "x" } });
    fireEvent.click(screen.getByText("Analyze with AI"));
    expect(await screen.findByText(/AI down/)).toBeTruthy();
  });
});