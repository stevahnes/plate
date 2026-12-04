// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/app/actions/auth", () => ({ lock: vi.fn(async () => {}) }));

import { AppShell } from "./app-shell";
import { MobileNav, SidebarNav, addMealHref } from "./nav";
import { usePathname, useRouter } from "next/navigation";

const router = {
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
  prefetch: vi.fn(),
};

beforeEach(() => {
  vi.mocked(usePathname).mockReturnValue("/");
});

describe("nav", () => {
  it("addMealHref builds an add link with a return path", () => {
    expect(addMealHref()).toBe("/add?from=%2F");
  });

  it("addMealHref returns /add when already on /add", () => {
    history.pushState({}, "", "/add");
    expect(addMealHref()).toBe("/add");
    history.pushState({}, "", "/");
  });

  it("renders the sidebar nav", () => {
    render(<SidebarNav />);
    expect(screen.getByText("Home")).toBeTruthy();
    expect(screen.getAllByRole("link").length).toBeGreaterThan(0);
  });

  it("records the weekly review as seen on /weekly", () => {
    vi.mocked(usePathname).mockReturnValue("/weekly");
    localStorage.clear();
    render(<SidebarNav />);
    expect(localStorage.getItem("plate:lastSeenWeeklyReview")).toBeTruthy();
  });

  it("renders the mobile nav", () => {
    render(<MobileNav isEditor={true} />);
    expect(screen.getAllByRole("link").length).toBeGreaterThan(0);
  });

  it("renders the read-only mobile nav without the FAB", () => {
    render(<MobileNav isEditor={false} />);
    expect(screen.getAllByRole("link")).toHaveLength(5);
    expect(screen.queryByLabelText("Log a meal")).toBeNull();
  });

  it("opens the add flow from the FAB", () => {
    vi.mocked(useRouter).mockReturnValue(router as never);
    render(<MobileNav isEditor={true} />);
    fireEvent.click(screen.getByLabelText("Log a meal"));
    expect(router.push).toHaveBeenCalled();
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

  it("renders the unlock screen without chrome", () => {
    vi.mocked(usePathname).mockReturnValue("/unlock");
    render(
      <AppShell isEditor={false}>
        <p>unlock</p>
      </AppShell>,
    );
    expect(screen.getByText("unlock")).toBeTruthy();
    expect(screen.queryByText("Plate")).toBeNull();
  });

  it("opens the quick log from the shell", () => {
    vi.mocked(useRouter).mockReturnValue(router as never);
    render(
      <AppShell isEditor={true}>
        <p>content</p>
      </AppShell>,
    );
    fireEvent.click(screen.getByText("Quick Log"));
    expect(router.push).toHaveBeenCalled();
  });
});