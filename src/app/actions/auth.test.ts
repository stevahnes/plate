import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  AUTH_COOKIE: "pt_auth",
  passcodeToken: vi.fn(async () => "hashed-token"),
  getSessionRole: vi.fn(async () => "edit"),
}));

import { getRole, lock, unlock } from "./auth";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { passcodeToken } from "@/lib/auth";

const store = { get: vi.fn(), set: vi.fn(), delete: vi.fn(), has: vi.fn(), getAll: vi.fn() };

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.APP_PASSCODE;
  delete process.env.APP_VIEW_PASSCODE;
  vi.mocked(cookies).mockResolvedValue(store as never);
});

function form(data: Record<string, string>): FormData {
  return { get: (k: string) => data[k] ?? "" } as unknown as FormData;
}

describe("unlock", () => {
  it("redirects home when no passcode is configured", async () => {
    await unlock({}, form({}));
    expect(redirect).toHaveBeenCalledWith("/");
  });

  it("returns an error on a wrong passcode", async () => {
    process.env.APP_PASSCODE = "right";
    const state = await unlock({}, form({ passcode: "wrong" }));
    expect(state).toEqual({ error: "Incorrect passcode. Try again." });
  });

  it("sets the cookie and redirects on a correct edit passcode", async () => {
    process.env.APP_PASSCODE = "right";
    await unlock({}, form({ passcode: "right", from: "/log" }));
    expect(passcodeToken).toHaveBeenCalledWith("right", "edit");
    expect(store.set).toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledWith("/log");
  });

  it("unlocks with a view passcode", async () => {
    process.env.APP_PASSCODE = "edit-pw";
    process.env.APP_VIEW_PASSCODE = "view-pw";
    await unlock({}, form({ passcode: "view-pw", from: "/" }));
    expect(passcodeToken).toHaveBeenCalledWith("view-pw", "view");
    expect(redirect).toHaveBeenCalledWith("/");
  });
});

describe("lock", () => {
  it("clears the cookie and redirects to unlock", async () => {
    await lock();
    expect(store.delete).toHaveBeenCalledWith("pt_auth");
    expect(redirect).toHaveBeenCalledWith("/unlock");
  });
});

describe("getRole", () => {
  it("returns null when no passcode is configured", async () => {
    expect(await getRole()).toBeNull();
  });

  it("reads the session role from the cookie when locked", async () => {
    process.env.APP_PASSCODE = "pw";
    const role = await getRole();
    expect(role).toBe("edit"); // mocked getSessionRole returns "edit"
    expect(store.get).toHaveBeenCalledWith("pt_auth");
  });
});