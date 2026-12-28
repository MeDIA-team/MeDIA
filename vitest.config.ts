import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "node",
    // The tests render a component to a string, so the tests include `.tsx` files.
    include: ["app/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"],
  },
})
