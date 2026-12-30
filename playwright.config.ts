import { defineConfig, devices } from "@playwright/test"

import { BASE_URL, CREDENTIALS } from "./tests/e2e/_instance"

/**
 * The end-to-end tests drive a browser against a running instance. The tests do not
 * build the app and do not start the app. The address of the instance comes from the
 * environment, so the same tests run against the dev server and against a deployment.
 */
export default defineConfig({
  testDir: "tests/e2e",
  // The instance has one set of data, so the tests run one at a time.
  fullyParallel: false,
  workers: 1,
  // A retry hides a test that fails only sometimes.
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: BASE_URL,
    // The browser answers the question of an instance with Basic authentication with the credentials.
    httpCredentials: CREDENTIALS ?? undefined,
    trace: "retain-on-failure",
  },
  projects: [
    // The check of the data of the instance, which needs no browser.
    {
      name: "data",
      testMatch: /data\.setup\.ts$/,
    },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], locale: "en-US" },
      // The tests count each expected value from the data of the instance, so no test runs after the check of the data fails.
      dependencies: ["data"],
    },
  ],
})
