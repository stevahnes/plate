import { beforeEach, describe, expect, it, vi } from "vitest";
import { proxy } from "./proxy";
import { passcodeToken } from "@/lib/auth";

beforeEach(() => {
  delete process.env.APP_PASSCODE;
  delete process.env.APP_VIEW_PASSCODE;
});

function req(path = "/log", cookie?: string) {
  const u = new URL(`https://x.test${path}`);
  const nextUrl = Object.assign(u, { clone: () => new URL(u.toString()) });
  return {
    cookies: { get: vi.fn(() => (cookie ? { value: cookie } : undefined)) },
    nextUrl,
  } as unknown as Parameters<typeof proxy>[0];
}

type ProxyResult = { type: string; url?: URL };

describe("proxy", () => {
  it("lets everything through when no passcode is set", async () => {
    const res = (await proxy(req())) as unknown as ProxyResult;
    expect(res.type).toBe("next");
  });

  it("redirects to unlock with a from param for an invalid cookie", async () => {
    process.env.APP_PASSCODE = "pw";
    const res = (await proxy(req("/log?q=1", "bad"))) as unknown as ProxyResult;
    expect(res.type).toBe("redirect");
    expect(res.url?.pathname).toBe("/unlock");
    expect(res.url?.searchParams.get("from")).toBe("/log?q=1");
  });

  it("allows a valid edit cookie through", async () => {
    process.env.APP_PASSCODE = "pw";
    const token = await passcodeToken("pw", "edit");
    const res = (await proxy(req("/", token))) as unknown as ProxyResult;
    expect(res.type).toBe("next");
  });

  it("allows a valid view cookie through", async () => {
    process.env.APP_PASSCODE = "pw";
    process.env.APP_VIEW_PASSCODE = "vw";
    const token = await passcodeToken("vw", "view");
    const res = (await proxy(req("/", token))) as unknown as ProxyResult;
    expect(res.type).toBe("next");
  });

  // G7 — proxy used to compare with `===`; it now shares `verifyToken` with
  // `getSessionRole`. Same-length wrong token is the case a length-only
  // short-circuit would wave through.
  it("redirects a wrong cookie of exactly the right length", async () => {
    process.env.APP_PASSCODE = "pw";
    const token = await passcodeToken("pw", "edit");
    const wrong = (token[0] === "0" ? "1" : "0") + token.slice(1);
    const res = (await proxy(req("/", wrong))) as unknown as ProxyResult;
    expect(res.type).toBe("redirect");
  });

  it("redirects a view token when no view passcode is configured", async () => {
    process.env.APP_PASSCODE = "pw";
    const token = await passcodeToken("vw", "view");
    const res = (await proxy(req("/", token))) as unknown as ProxyResult;
    expect(res.type).toBe("redirect");
  });
});