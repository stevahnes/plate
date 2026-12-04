// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Markdown } from "./markdown";

describe("Markdown links", () => {
  it("opens links in a new tab with noopener", () => {
    render(<Markdown>[visit](https://example.com)</Markdown>);
    const link = screen.getByRole("link", { name: "visit" });
    expect(link).toHaveAttribute("href", "https://example.com");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });
});