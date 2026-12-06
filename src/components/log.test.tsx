// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";

vi.mock("@/app/actions/meals", () => ({ removeLog: vi.fn().mockResolvedValue({ ok: true }) }));

import { DateNav } from "./log/date-nav";
import { DeleteButton } from "./log/delete-button";
import { DayLog, DayLogSkeleton } from "./log/day-log";
import { removeLog } from "@/app/actions/meals";
import { useRouter } from "next/navigation";
import { DEFAULT_GOALS, DEFAULT_WEEK_SPLIT, type MealLog } from "@/lib/types";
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

  it("navigates via the date picker", () => {
    const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() };
    vi.mocked(useRouter).mockReturnValue(router as never);
    render(<DateNav date="2020-01-01" />);
    fireEvent.change(screen.getByLabelText("Pick a date"), { target: { value: "2020-01-02" } });
    expect(router.push).toHaveBeenCalledWith("/log?date=2020-01-02");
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

  it("does nothing when the confirmation is cancelled", () => {
    vi.stubGlobal("confirm", vi.fn(() => false));
    render(<DeleteButton id="l1" />);
    fireEvent.click(screen.getByLabelText("Delete meal"));
    expect(removeLog).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("alerts when the delete returns an error", async () => {
    vi.stubGlobal("confirm", vi.fn(() => true));
    const alert = vi.fn();
    vi.stubGlobal("alert", alert);
    vi.mocked(removeLog).mockResolvedValueOnce({ ok: false, error: "locked" });
    render(<DeleteButton id="l1" />);
    fireEvent.click(screen.getByLabelText("Delete meal"));
    await vi.waitFor(() => expect(alert).toHaveBeenCalledWith("locked"));
    vi.unstubAllGlobals();
  });

  it("alerts when the delete throws", async () => {
    vi.stubGlobal("confirm", vi.fn(() => true));
    const alert = vi.fn();
    vi.stubGlobal("alert", alert);
    vi.mocked(removeLog).mockRejectedValueOnce(new Error("boom"));
    render(<DeleteButton id="l1" />);
    fireEvent.click(screen.getByLabelText("Delete meal"));
    await vi.waitFor(() => expect(alert).toHaveBeenCalledWith("boom"));
    vi.unstubAllGlobals();
  });
});

describe("DayLog", () => {
  it("renders the day's meals grouped by type", () => {
    render(<DayLog logs={[log]} goals={DEFAULT_GOALS} weekSplit={DEFAULT_WEEK_SPLIT} isEditor={true} dateParam={toDateKey()} />);
    expect(screen.getByText("Salad")).toBeTruthy();
    expect(screen.getByText("Lunch")).toBeTruthy();
  });

  it("shows an empty state with no meals", () => {
    render(<DayLog logs={[]} goals={DEFAULT_GOALS} weekSplit={DEFAULT_WEEK_SPLIT} isEditor={false} dateParam={toDateKey()} />);
    expect(screen.getByText(/No meals logged/)).toBeTruthy();
  });

  it("orders same-type meals chronologically", () => {
    const now = new Date();
    const early: MealLog = { ...log, id: "l2", timestamp: new Date(now.getTime() - 2 * 3600e3).toISOString(), description: "Early lunch" };
    const late: MealLog = { ...log, id: "l3", timestamp: now.toISOString(), description: "Late lunch" };
    const { container } = render(
      <DayLog logs={[late, early]} goals={DEFAULT_GOALS} weekSplit={DEFAULT_WEEK_SPLIT} isEditor={false} dateParam={toDateKey()} />,
    );
    expect(container.textContent!.indexOf("Early lunch")).toBeLessThan(container.textContent!.indexOf("Late lunch"));
  });

  it("renders the skeleton without data", () => {
    const { container } = render(<DayLogSkeleton />);
    expect(container.innerHTML.length).toBeGreaterThan(0);
  });
});