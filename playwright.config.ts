import { defineConfig, devices } from "@playwright/test"

/**
 * The end-to-end tests drive a browser against a running instance. The tests do not
 * build the app and do not start the app. The address of the instance comes from the
 * environment, so the same tests run against the dev server and against a deployment.
 */
const baseURL = process.env.MEDIA_E2E_BASE_URL ?? "http://localhost:8080"

export default defineConfig({
  testDir: "tests/e2e",
  // The instance has one set of data, so the tests run one at a time.
  fullyParallel: false,
  workers: 1,
  // A retry hides a test that fails only sometimes.
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], locale: "en-US" },
    },
  ],
})
