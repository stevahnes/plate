// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/app/actions/auth", () => ({
  unlock: vi.fn(async () => ({})),
  type: {} as never,
}));

import { UnlockForm, UnlockIcon } from "./unlock-form";

describe("UnlockForm", () => {
  it("renders the passcode form", () => {
    render(<UnlockForm from="/log" />);
    expect(screen.getByLabelText("Passcode")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Unlock/ })).toBeTruthy();
  });
});

describe("UnlockIcon", () => {
  it("renders the lock icon", () => {
    const { container } = render(<UnlockIcon />);
    expect(container.querySelector("svg")).toBeTruthy();
  });
});