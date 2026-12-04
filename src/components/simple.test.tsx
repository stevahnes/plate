// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";

vi.mock("react-markdown", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("remark-gfm", () => ({ default: () => undefined }));

const { setThemeMock } = vi.hoisted(() => ({ setThemeMock: vi.fn() }));
vi.mock("next-themes", () => ({
  ThemeProvider: ({ children }: { children?: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children),
  useTheme: () => ({ theme: "light", setTheme: setThemeMock, resolvedTheme: "light", themes: ["light", "dark"] }),
}));

import { ConfigBanner } from "./config-banner";
import { ErrorBanner } from "./error-banner";
import { Markdown } from "./markdown";
import { MacroInline, MacroPills } from "./macro-pills";
import { ClientOnly, useIsClient } from "./client-only";
import { ThemeToggle } from "./theme-toggle";
import { ThemeProvider } from "./theme-provider";
import { MacroBar, MacroRing } from "./macro-ring";
import { Greeting } from "./dashboard/greeting";

const log = { calories: 500, protein_g: 30, carbs_g: 40, fats_g: 20, cholesterol_mg: 50, fibre_g: 5 };

function Probe() {
  return <>{useIsClient() ? "yes" : "no"}</>;
}

describe("simple components", () => {
  it("ConfigBanner returns null when configured and copy when not", () => {
    const { container } = render(<ConfigBanner configured={true} />);
    expect(container.firstChild).toBeNull();
    render(<ConfigBanner configured={false} />);
    expect(screen.getByText(/isn't connected/)).toBeTruthy();
  });

  it("ErrorBanner returns null without an error", () => {
    const { container } = render(<ErrorBanner error={null} />);
    expect(container.firstChild).toBeNull();
    render(<ErrorBanner error="boom" />);
    expect(screen.getByText("boom")).toBeTruthy();
  });

  it("Markdown renders text", () => {
    render(<Markdown>**hi**</Markdown>);
    expect(screen.getByText("**hi**")).toBeTruthy();
  });

  it("MacroPills and MacroInline render each macro", () => {
    render(<MacroPills log={log} />);
    expect(screen.getByText(/kcal/)).toBeTruthy();
    render(<MacroInline log={log} />);
    expect(screen.getByText("Protein")).toBeTruthy();
  });

  it("useIsClient is true and ClientOnly renders children on the client", () => {
    render(<Probe />);
    expect(screen.getByText("yes")).toBeTruthy();
    render(
      <ClientOnly>
        <span>kid</span>
      </ClientOnly>,
    );
    expect(screen.getByText("kid")).toBeTruthy();
  });

  it("ThemeToggle renders a three-way control", () => {
    render(<ThemeToggle />);
    expect(screen.getAllByRole("radio")).toHaveLength(3);
  });

  it("ThemeToggle sets the theme from a radio", () => {
    render(<ThemeToggle />);
    fireEvent.click(screen.getByLabelText("Dark"));
    expect(setThemeMock).toHaveBeenCalledWith("dark");
  });

  it("ThemeProvider renders children", () => {
    render(
      <ThemeProvider>
        <span>child</span>
      </ThemeProvider>,
    );
    expect(screen.getByText("child")).toBeTruthy();
  });

  it("MacroRing and MacroBar render values and captions", () => {
    render(<MacroRing value={2000} range={{ min: 1800, max: 2200 }} label="Eaten" unit="kcal" color="var(--calories)" />);
    expect(screen.getByText("Eaten")).toBeTruthy();
    render(<MacroBar value={40} range={{ min: 30, max: 0 }} label="Protein" unit="g" color="var(--protein)" />);
    expect(screen.getByText("Protein")).toBeTruthy();
  });

  it("MacroRing shows an over-budget caption", () => {
    render(<MacroRing value={2500} range={{ min: 1800, max: 2200 }} label="Eaten" unit="kcal" color="var(--calories)" />);
    expect(screen.getByText(/300 kcal over/)).toBeTruthy();
  });

  it("Greeting renders a non-empty string", () => {
    const { container } = render(<Greeting />);
    expect(container.textContent?.length).toBeGreaterThan(0);
  });
});