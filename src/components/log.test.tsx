// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";

vi.mock("@/app/actions/meals", () => ({ removeLog: vi.fn().mockResolvedValue({ ok: true }) }));

import { DateNav } from "./log/date-nav";
import { DeleteButton } from "./log/delete-button";
import { DayLog } from "./log/day-log";
import { removeLog } from "@/app/actions/meals";
import { DEFAULT_GOALS, type MealLog } from "@/lib/types";
import { toDateKey } from "@/lib/utils";

const log: MealLog = {
  id: "l1", timestamp: new Date().toISOString(), date: toDateKey(), meal_type: "Lunch",
  description: "Salad", calories: 500, protein_g: 30, carbs_g: 40, fats_g: 20,
  cholesterol_mg: 50, fibre_g: 5, location: "Cafe",
};

describe("DateNav", () => {
  it("renders prev/next and the date label", () => {
    render(<DateNav date={toDateKey()} />);
    expect(screen.getByLabelText("Previous day")).toBeTruthy();
    expect(screen.getByText("Today")).toBeTruthy();
    // Can't navigate past today.
    expect((screen.getByLabelText("Next day") as HTMLButtonElement).disabled).toBe(true);
  });

  it("navigates via prev/next for a past date", () => {
    render(<DateNav date="2020-01-01" />);
    fireEvent.click(screen.getByLabelText("Previous day"));
    fireEvent.click(screen.getByLabelText("Next day"));
    expect(screen.getByLabelText("Previous day")).toBeTruthy();
  });

  it("shows a label and enabled next for a past date", () => {
    render(<DateNav date="2020-01-01" />);
    expect((screen.getByLabelText("Next day") as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("DeleteButton", () => {
  it("asks for confirmation and deletes", () => {
    vi.stubGlobal("confirm", vi.fn(() => true));
    render(<DeleteButton id="l1" />);
    fireEvent.click(screen.getByLabelText("Delete meal"));
    expect(removeLog).toHaveBeenCalledWith("l1");
    vi.unstubAllGlobals();
  });
});

describe("DayLog", () => {
  it("renders the day's meals grouped by type", () => {
    render(<DayLog logs={[log]} goals={DEFAULT_GOALS} isEditor={true} dateParam={toDateKey()} />);
    expect(screen.getByText("Salad")).toBeTruthy();
    expect(screen.getByText("Lunch")).toBeTruthy();
  });

  it("shows an empty state with no meals", () => {
    render(<DayLog logs={[]} goals={DEFAULT_GOALS} isEditor={false} dateParam={toDateKey()} />);
    expect(screen.getByText(/No meals logged/)).toBeTruthy();
  });
});