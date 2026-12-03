import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

// Unmount rendered components after each test (mirrors RTL auto-cleanup when
// vitest `globals` are off).
afterEach(() => {
  cleanup();
});

/* ------------------------------------------------------------------ */
/* Next internals — mocked globally so server actions, route handlers,  */
/* the proxy, and components load in a plain Vitest runtime.           */
/* ------------------------------------------------------------------ */

vi.mock("next/headers", () => ({
  cookies: vi.fn(() =>
    Promise.resolve({
      get: vi.fn(() => undefined),
      set: vi.fn(),
      delete: vi.fn(),
      has: vi.fn(() => false),
      getAll: vi.fn(() => []),
    }),
  ),
  headers: vi.fn(() => Promise.resolve(new Map())),
}));

vi.mock("next/cache", () => ({
  // `unstable_cache(fn, …)` collapses to the wrapped fn so cached readers hit
  // the underlying (mocked) sheets fn directly.
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
  refresh: vi.fn(),
  cacheTag: vi.fn(),
  unstable_noStore: vi.fn(),
}));

vi.mock("next/server", () => ({
  // Run `after` tasks immediately so usage-logging is synchronous/assertable.
  after: (cb: () => unknown) => {
    void cb();
  },
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({
      status: init?.status ?? 200,
      body,
      json: async () => body,
    }),
    next: () => ({ type: "next" }),
    redirect: (url: string) => ({ type: "redirect", url }),
  },
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  usePathname: vi.fn(() => "/"),
  useRouter: vi.fn(() => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  })),
  useSearchParams: vi.fn(() => new URLSearchParams()),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: unknown;
    children?: React.ReactNode;
    [k: string]: unknown;
  }) =>
    React.createElement(
      "a",
      {
        href: typeof href === "string" ? href : (href as { pathname?: string })?.pathname ?? "#",
        ...rest,
      },
      children,
    ),
}));

vi.mock("next-themes", () => ({
  ThemeProvider: ({ children }: { children?: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children),
  useTheme: () => ({
    theme: "light",
    setTheme: vi.fn(),
    resolvedTheme: "light",
    themes: ["light", "dark"],
  }),
}));