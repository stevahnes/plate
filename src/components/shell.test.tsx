// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/app/actions/auth", () => ({ lock: vi.fn(async () => {}) }));

import { AppShell } from "./app-shell";
import { MobileNav, SidebarNav, addMealHref } from "./nav";

describe("nav", () => {
  it("addMealHref builds an add link with a return path", () => {
    expect(addMealHref()).toBe("/add?from=%2F");
  });

  it("renders the sidebar nav", () => {
    render(<SidebarNav />);
    expect(screen.getByText("Home")).toBeTruthy();
    expect(screen.getAllByRole("link").length).toBeGreaterThan(0);
  });

  it("renders the mobile nav", () => {
    render(<MobileNav isEditor={true} />);
    expect(screen.getAllByRole("link").length).toBeGreaterThan(0);
  });
});

describe("AppShell", () => {
  it("renders the full shell with children", () => {
    render(
      <AppShell isEditor={true}>
        <p>content</p>
      </AppShell>,
    );
    expect(screen.getByText("content")).toBeTruthy();
  });
});