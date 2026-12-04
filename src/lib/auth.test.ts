import { afterEach, describe, expect, it } from "vitest";
import {
  AUTH_COOKIE,
  getSessionRole,
  isPasscodeConfigured,
  passcodeToken,
  verifyToken,
} from "./auth";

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

// R11 / G7 — `verifyToken` is now the single comparison path for both
// `getSessionRole` and `proxy`, so pin its accept/reject behaviour directly.
describe("verifyToken", () => {
  it("accepts the token for the matching passcode and role", async () => {
    process.env.APP_PASSCODE = EDIT;
    const token = await passcodeToken(EDIT, "edit");
    expect(await verifyToken(token, EDIT, "edit")).toBe(true);
  });

  it("rejects a wrong token of exactly the same length", async () => {
    process.env.APP_PASSCODE = EDIT;
    const token = await passcodeToken(EDIT, "edit");
    // Flip the first hex digit — same length, so the compare can't short-circuit
    // on length and must actually compare the bytes.
    const wrong = (token[0] === "0" ? "1" : "0") + token.slice(1);
    expect(wrong).toHaveLength(token.length);
    expect(await verifyToken(wrong, EDIT, "edit")).toBe(false);
  });

  it("rejects the right passcode under the wrong role", async () => {
    process.env.APP_PASSCODE = EDIT;
    const editToken = await passcodeToken(EDIT, "edit");
    expect(await verifyToken(editToken, EDIT, "view")).toBe(false);
  });

  it("rejects a missing cookie", async () => {
    process.env.APP_PASSCODE = EDIT;
    expect(await verifyToken(undefined, EDIT, "edit")).toBe(false);
    expect(await verifyToken("", EDIT, "edit")).toBe(false);
  });
});

describe("appAuthSecret precedence", () => {
  it("derives tokens under secret / passcode / neither", async () => {
    process.env.APP_AUTH_SECRET = "s1";
    process.env.APP_PASSCODE = "p1";
    expect(await passcodeToken("x1", "edit")).toMatch(/^[0-9a-f]{64}$/);

    delete process.env.APP_AUTH_SECRET;
    expect(await passcodeToken("x2", "edit")).toMatch(/^[0-9a-f]{64}$/);

    // With neither secret nor passcode, the `?? ""` fallback yields an empty
    // key, which WebCrypto rejects — so token derivation rejects.
    delete process.env.APP_PASSCODE;
    await expect(passcodeToken("x3", "edit")).rejects.toThrow();
  });
});
