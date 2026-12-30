import { execFile } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

const ROOT = join(import.meta.dirname, "..")

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "media-server-main-"))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

/**
 * Runs the script with only the given environment variables, in a directory of the
 * test. The directory has no build of the app, so a script that passes the check of
 * the settings fails when the script loads the build.
 */
function run(env: Record<string, string>): Promise<{ status: number, stdout: string, stderr: string }> {
  return new Promise((resolve) => {
    execFile(join(ROOT, "node_modules/.bin/tsx"), [join(ROOT, "server/main.ts")], { cwd: dir, env: { PATH: process.env.PATH, ...env }, timeout: 30_000 }, (error, stdout, stderr) => {
      resolve({ status: error === null ? 0 : Number(error.code), stdout, stderr })
    })
  })
}

describe("the script of the web server", () => {
  it("is the script that npm start and the production image run", () => {
    const scripts = (JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> }).scripts
    expect(scripts.start).toBe("tsx server/main.ts")
    const runtimeStage = readFileSync(join(ROOT, "Dockerfile"), "utf8").split(/^FROM node AS runtime$/m)[1] ?? ""
    expect(/^CMD (.+)$/m.exec(runtimeStage)?.[1]).toBe("[\"tsx\", \"server/main.ts\"]")
  })

  it.each([
    ["BASIC_ENABLED is true and the password is empty", { PORT: "8080", BASIC_ENABLED: "true", BASIC_AUTH_USER: "media", BASIC_AUTH_PASS: "" }, "BASIC_ENABLED is true, but BASIC_AUTH_PASS is empty. Set a password.\n"],
    ["BASIC_ENABLED is true and the user name is not set", { PORT: "8080", BASIC_ENABLED: "true", BASIC_AUTH_PASS: "s3cret-Zx9" }, "BASIC_ENABLED is true, but BASIC_AUTH_USER is empty. Set a user name.\n"],
    ["BASIC_ENABLED is neither true nor false", { PORT: "8080", BASIC_ENABLED: "True", BASIC_AUTH_USER: "media", BASIC_AUTH_PASS: "s3cret-Zx9" }, "BASIC_ENABLED is \"True\". Set BASIC_ENABLED to true or false.\n"],
    ["PORT is not set", { BASIC_ENABLED: "false" }, "PORT is \"\". Set PORT to a port number from 1 to 65535.\n"],
    ["PORT and BASIC_ENABLED are wrong", { PORT: "http", BASIC_ENABLED: "yes" }, "PORT is \"http\". Set PORT to a port number from 1 to 65535.\nBASIC_ENABLED is \"yes\". Set BASIC_ENABLED to true or false.\n"],
  ])("ends with the status 1 and writes the reason, before the script loads the build, if %s", async (_name, env, reason) => {
    expect(await run(env)).toEqual({ status: 1, stdout: "", stderr: `${reason}The web server did not start.\n` })
  })

  it.each([
    ["without Basic authentication", { PORT: "8080" }],
    ["with Basic authentication", { PORT: "8080", BASIC_ENABLED: "true", BASIC_AUTH_USER: "media", BASIC_AUTH_PASS: "s3cret-Zx9" }],
  ])("loads the build of the directory in which the script runs, for right settings %s", async (_name, env) => {
    const result = await run(env)
    expect(result.status).toBe(1)
    expect(result.stdout).toBe("")
    expect(result.stderr).toContain(join(dir, "build/server/index.js"))
    expect(result.stderr).not.toContain("The web server did not start.")
    expect(result.stderr).not.toContain("s3cret-Zx9")
  })
})
