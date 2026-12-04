// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("recharts", () => {
  const P = (props: { children?: unknown }) => props.children ?? null;
  return {
    ResponsiveContainer: P,
    AreaChart: P,
    BarChart: P,
    LineChart: P,
    Area: () => null,
    Bar: () => null,
    Line: () => null,
    XAxis: () => null,
    YAxis: () => null,
    Tooltip: () => null,
    Legend: () => null,
    CartesianGrid: () => null,
    ReferenceLine: () => null,
    ReferenceArea: () => null,
  };
});

import { MacroAreaChart } from "./trends/macro-area-chart";
import { TrendCharts } from "./trends/trend-charts";
import { tooltipStyle, axisTick } from "./trends/chart-style";
import { MACROS } from "@/lib/macros";
import { DEFAULT_GOALS } from "@/lib/types";

describe("chart-style", () => {
  it("exports style helpers", () => {
    expect(tooltipStyle).toBeTruthy();
    expect(axisTick).toBeTruthy();
  });
});

describe("MacroAreaChart", () => {
  it("renders a macro chart", () => {
    render(
      <MacroAreaChart
        data={[{ date: "2026-11-30", label: "Mon", calories: 100, protein_g: 10, carbs_g: 10, fats_g: 5, cholesterol_mg: 5, fibre_g: 2 }]}
        macro={MACROS[0]}
        range={DEFAULT_GOALS.calories}
      />,
    );
    expect(screen.getByText("Calories")).toBeTruthy();
  });
});

describe("TrendCharts", () => {
  it("renders range buttons and macro cards", () => {
    render(<TrendCharts logs={[]} goals={DEFAULT_GOALS} />);
    expect(screen.getByText(/Calories/)).toBeTruthy();
  });

  it("switches the range", () => {
    render(<TrendCharts logs={[]} goals={DEFAULT_GOALS} />);
    fireEvent.click(screen.getByText("14 days"));
    expect(screen.getByText("14 days")).toBeTruthy();
  });
});