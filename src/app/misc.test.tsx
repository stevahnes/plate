// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import Error from "./error";
import Loading from "./loading";

describe("Error page", () => {
  it("renders the error message and a reset button", () => {
    render(<Error error={{ message: "Boom" } as Error & { digest?: string }} reset={() => {}} />);
    expect(screen.getByText("Boom")).toBeTruthy();
    expect(screen.getByText("Try again")).toBeTruthy();
  });
});

describe("Loading page", () => {
  it("renders skeleton placeholders", () => {
    const { container } = render(<Loading />);
    expect(container.querySelectorAll("div").length).toBeGreaterThan(0);
  });
});