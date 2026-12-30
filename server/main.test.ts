import { execFile, spawn, type ChildProcess } from "node:child_process"
import { once } from "node:events"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createServer, type AddressInfo, type Server } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

const ROOT = join(import.meta.dirname, "..")

/** The arguments of node that run the script as the image does, from any directory. */
const SCRIPT = ["--import", import.meta.resolve("tsx"), join(ROOT, "server/main.ts")]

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
    execFile(process.execPath, SCRIPT, { cwd: dir, env: { PATH: process.env.PATH, ...env }, timeout: 30_000 }, (error, stdout, stderr) => {
      resolve({ status: error === null ? 0 : Number(error.code), stdout, stderr })
    })
  })
}

describe("the script of the web server", () => {
  it("is the script that npm start and the production image run", () => {
    const scripts = (JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> }).scripts
    expect(scripts.start).toBe("node --import tsx server/main.ts")
    const runtimeStage = readFileSync(join(ROOT, "Dockerfile"), "utf8").split(/^FROM node AS runtime$/m)[1] ?? ""
    expect(/^CMD (.+)$/m.exec(runtimeStage)?.[1]).toBe("[\"node\", \"--import\", \"tsx\", \"server/main.ts\"]")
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

/**
 * A build with one route in the form that `react-router build` writes. The answer has
 * two parts: the NODE_ENV of the web server, and, 700 ms later, the word `end`.
 */
const SMALL_BUILD = `
const parts = async function* () {
  yield new TextEncoder().encode(process.env.NODE_ENV + " ")
  await new Promise((resolve) => setTimeout(resolve, 700))
  yield new TextEncoder().encode("end")
}
const loader = () => new Response(ReadableStream.from(parts()))
export const assetsBuildDirectory = "build/client"
export const publicPath = "/"
export const basename = "/"
export const future = {}
export const ssr = true
export const isSpaMode = false
export const prerender = []
export const routeDiscovery = { mode: "initial" }
export const assets = { version: "1", url: "", entry: { module: "", imports: [] }, routes: {} }
export const entry = { module: { default: () => new Response("page") } }
export const routes = { root: { id: "root", path: "", module: { loader } } }
`

describe("the script of the web server with a build", () => {
  let running: ChildProcess[]
  let ports: Server[]

  beforeEach(() => {
    running = []
    ports = []
    mkdirSync(join(dir, "build/server"), { recursive: true })
    mkdirSync(join(dir, "build/client"))
    writeFileSync(join(dir, "package.json"), "{\"type\":\"module\"}")
    writeFileSync(join(dir, "build/server/index.js"), SMALL_BUILD)
  })

  afterEach(() => {
    for (const child of running) child.kill("SIGKILL")
    for (const port of ports) port.close()
  })

  /** Takes a free port of all addresses, as the web server does. */
  async function takePort(): Promise<{ port: number, server: Server }> {
    const server = createServer().listen(0)
    ports.push(server)
    await once(server, "listening")
    return { port: (server.address() as AddressInfo).port, server }
  }

  /** Starts the script, and collects the output while the script runs. */
  function start(port: number): { child: ChildProcess, output: { stdout: string, stderr: string }, ended: Promise<unknown[]> } {
    const child = spawn(process.execPath, SCRIPT, { cwd: dir, env: { PATH: process.env.PATH, PORT: String(port) } })
    running.push(child)
    const output = { stdout: "", stderr: "" }
    child.stdout.on("data", (text: Buffer) => output.stdout += text.toString())
    child.stderr.on("data", (text: Buffer) => output.stderr += text.toString())
    return { child, output, ended: once(child, "close") }
  }

  it.each(["SIGTERM", "SIGINT"] as const)("completes the answer on its way after the signal %s, and then ends with the status 0", async (signal) => {
    const { port, server } = await takePort()
    server.close()
    await once(server, "close")
    const { child, output, ended } = start(port)
    await expect.poll(() => output.stdout, { timeout: 20_000 }).toBe(`The web server listens on the port ${port}, without Basic authentication.\n`)
    const response = await fetch(`http://127.0.0.1:${port}/?a=1`)
    const parts: string[] = []
    for await (const part of response.body ?? []) {
      if (parts.length === 0) child.kill(signal)
      parts.push(new TextDecoder().decode(part))
    }
    // The script runs without NODE_ENV, so the app runs with the code for production.
    expect(parts.join("")).toBe("production end")
    expect(await ended).toEqual([0, null])
    expect(output.stdout).toMatch(/\nGET \/\?a=1 200 - - [0-9.]+ ms\n$/)
    expect(output.stderr).toBe("")
  }, 30_000)

  it("completes the answer on its way after the signal SIGTERM, also while the web server is busy", async () => {
    // Between the two parts of the answer, the web server does not reach its event loop for 600 ms, as for a large JSON.
    writeFileSync(join(dir, "build/server/index.js"), SMALL_BUILD.replace("setTimeout(resolve, 700))", "setTimeout(resolve, 50))\n  for (const end = Date.now() + 600; Date.now() < end;);"))
    const { port, server } = await takePort()
    server.close()
    await once(server, "close")
    const { child, output, ended } = start(port)
    await expect.poll(() => output.stdout, { timeout: 20_000 }).toContain("The web server listens on the port")
    const response = await fetch(`http://127.0.0.1:${port}/`)
    const parts: string[] = []
    for await (const part of response.body ?? []) {
      if (parts.length === 0) {
        setTimeout(() => {
          child.kill("SIGTERM")
        }, 200)
      }
      parts.push(new TextDecoder().decode(part))
    }
    expect(parts.join("")).toBe("production end")
    expect(await ended).toEqual([0, null])
  }, 30_000)

  it("ends with another status than 0 and writes the reason, if another program has the port", async () => {
    const { port } = await takePort()
    const { output, ended } = start(port)
    const [status] = await ended
    expect(status).toBe(1)
    expect(output.stdout).toBe("")
    // The address in the reason is `::` or `0.0.0.0`, because a machine can be without IPv6.
    expect(output.stderr).toMatch(new RegExp(`EADDRINUSE: address already in use \\S*:${port}\\b`))
  }, 30_000)
})
