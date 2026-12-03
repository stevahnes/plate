import { afterEach, describe, expect, it } from "vitest";
import { AUTH_COOKIE, getSessionRole, isPasscodeConfigured, passcodeToken } from "./auth";

const EDIT = "edit-pass-1";
const VIEW = "view-pass-2";

afterEach(() => {
  delete process.env.APP_PASSCODE;
  delete process.env.APP_VIEW_PASSCODE;
  delete process.env.APP_AUTH_SECRET;
});

describe("isPasscodeConfigured", () => {
  it("reflects APP_PASSCODE", () => {
    expect(isPasscodeConfigured()).toBe(false);
    process.env.APP_PASSCODE = EDIT;
    expect(isPasscodeConfigured()).toBe(true);
  });
});

describe("passcodeToken", () => {
  it("produces a deterministic 64-char hex token", async () => {
    process.env.APP_PASSCODE = EDIT;
    const a = await passcodeToken(EDIT, "edit");
    const b = await passcodeToken(EDIT, "edit");
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it("distinguishes edit and view roles", async () => {
    process.env.APP_PASSCODE = EDIT;
    process.env.APP_VIEW_PASSCODE = EDIT; // same passcode string
    expect(await passcodeToken(EDIT, "edit")).not.toBe(await passcodeToken(EDIT, "view"));
  });
});

describe("getSessionRole", () => {
  it("returns null for a missing cookie or no passcode", async () => {
    expect(await getSessionRole(undefined)).toBeNull();
    expect(await getSessionRole("")).toBeNull();
  });

  it("accepts a valid edit token", async () => {
    process.env.APP_PASSCODE = EDIT;
    const token = await passcodeToken(EDIT, "edit");
    expect(await getSessionRole(token)).toBe("edit");
  });

  it("accepts a valid view token", async () => {
    process.env.APP_PASSCODE = EDIT;
    process.env.APP_VIEW_PASSCODE = VIEW;
    const token = await passcodeToken(VIEW, "view");
    expect(await getSessionRole(token)).toBe("view");
  });

  it("rejects an invalid token", async () => {
    process.env.APP_PASSCODE = EDIT;
    expect(await getSessionRole("deadbeef")).toBeNull();
  });

  it("exposes the auth cookie name", () => {
    expect(AUTH_COOKIE).toBe("pt_auth");
  });
});