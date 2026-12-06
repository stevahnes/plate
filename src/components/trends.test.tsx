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
    // Surface the label text so goal-band assertions can see which bounds were
    // drawn; recharts itself renders these into the SVG.
    ReferenceLine: (props: { label?: { value?: string } }) =>
      props.label?.value ? <span>{props.label.value}</span> : null,
    ReferenceArea: () => null,
  };
});

import { MacroAreaChart } from "./trends/macro-area-chart";
import { TrendCharts } from "./trends/trend-charts";
import { tooltipStyle, axisTick } from "./trends/chart-style";
import { MACROS, MACRO_BY_KEY } from "@/lib/macros";
import { DEFAULT_GOALS, DEFAULT_WEEK_SPLIT } from "@/lib/types";

describe("chart-style", () => {
  it("exports style helpers", () => {
    expect(tooltipStyle).toBeTruthy();
    expect(axisTick).toBeTruthy();
  });
});

const SPLIT_ON = { ...DEFAULT_WEEK_SPLIT, enabled: true };

describe("goal bands under the weekday/weekend split", () => {
  // The page draws three goal-bearing charts: calories (a band), cholesterol
  // (a ceiling that splits) and fibre (a floor that is held every day).
  it("draws one unlabelled band per chart when the split is off", () => {
    render(<TrendCharts logs={[]} goals={DEFAULT_GOALS} weekSplit={DEFAULT_WEEK_SPLIT} />);
    expect(screen.getAllByText("Ceiling")).toHaveLength(2); // calories + cholesterol
    expect(screen.getAllByText("Floor")).toHaveLength(2); // calories + fibre
    expect(screen.queryByText(/Mon–Thu/)).toBeNull();
    expect(screen.queryByText(/Sat–Sun/)).toBeNull();
  });

  it("draws both bands when the split is on, so a weekend day is judged fairly", () => {
    render(<TrendCharts logs={[]} goals={DEFAULT_GOALS} weekSplit={SPLIT_ON} />);
    expect(screen.getAllByText("Mon–Thu ceiling")).toHaveLength(2); // calories + cholesterol
    expect(screen.getAllByText("Sat–Sun ceiling")).toHaveLength(2);
    expect(screen.getAllByText("Mon–Thu floor")).toHaveLength(1); // the calorie band
    expect(screen.getAllByText("Sat–Sun floor")).toHaveLength(1);
  });

  it("leaves the fibre floor as a single line, since floors are held", () => {
    render(<TrendCharts logs={[]} goals={DEFAULT_GOALS} weekSplit={SPLIT_ON} />);
    // Fibre keeps the plain "Floor" label — no relaxed counterpart was passed.
    expect(screen.getAllByText("Floor")).toHaveLength(1);
  });
});

describe("MacroAreaChart", () => {
  it("draws a second line only when a differing relaxed bound is given", () => {
    const data = [{ date: "2026-11-30", label: "Mon", calories: 100, protein_g: 10, carbs_g: 10, fats_g: 5, cholesterol_mg: 5, fibre_g: 2 }];
    const { unmount } = render(
      <MacroAreaChart
        data={data}
        macro={MACRO_BY_KEY.cholesterol_mg}
        range={{ min: 0, max: 284 }}
        relaxedRange={{ min: 0, max: 341 }}
      />,
    );
    expect(screen.getByText("Mon–Thu ceiling")).toBeTruthy();
    expect(screen.getByText("Sat–Sun ceiling")).toBeTruthy();
    unmount();

    // An identical relaxed bound (e.g. a 0% boost) is not a split.
    render(
      <MacroAreaChart
        data={data}
        macro={MACRO_BY_KEY.cholesterol_mg}
        range={{ min: 0, max: 300 }}
        relaxedRange={{ min: 0, max: 300 }}
      />,
    );
    expect(screen.getByText("Ceiling")).toBeTruthy();
    expect(screen.queryByText(/Sat–Sun/)).toBeNull();
  });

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
    render(<TrendCharts logs={[]} goals={DEFAULT_GOALS} weekSplit={DEFAULT_WEEK_SPLIT} />);
    expect(screen.getByText(/Calories/)).toBeTruthy();
  });

  it("switches the range", () => {
    render(<TrendCharts logs={[]} goals={DEFAULT_GOALS} weekSplit={DEFAULT_WEEK_SPLIT} />);
    fireEvent.click(screen.getByText("14 days"));
    expect(screen.getByText("14 days")).toBeTruthy();
  });
});