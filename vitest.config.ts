import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "node",
    // The tests render a component to a string, so the tests include `.tsx` files.
    // Playwright collects `tests/e2e/*.spec.ts`, so a test of a helper of the end-to-end tests is directly in `tests/`.
    include: ["app/**/*.test.{ts,tsx}", "scripts/**/*.test.ts", "server/**/*.test.ts", "tests/*.test.ts"],
  },
})
