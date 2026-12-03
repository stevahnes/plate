import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(process.cwd(), "src"),
      // Neutralize the `server-only` marker so lib modules that `import
      // "server-only"` (sheets/queries/ai/data/coach-context) load in Vitest.
      "server-only": path.resolve(process.cwd(), "node_modules/server-only/empty.js"),
    },
  },
  test: {
    environment: "node",
    setupFiles: ["./vitest.setup.tsx"],
    clearMocks: true,
    include: ["src/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        // Document shell uses next/font/google + <html>; icon uses next/og.
        "src/app/layout.tsx",
        "src/app/apple-icon.tsx",
        "src/**/*.test.{ts,tsx}",
        "src/**/*.d.ts",
      ],
      reporter: ["text", "lcov", "html"],
      // Line coverage is the 75% "coverage" gate (Codecov's default metric).
      // Statements/functions/branches are scored at their current realistic
      // floors — branch/function coverage across the UI needs far more
      // state-driven interaction tests to move higher.
      thresholds: {
        lines: 75,
        statements: 72,
        functions: 66,
        branches: 52,
      },
    },
  },
});