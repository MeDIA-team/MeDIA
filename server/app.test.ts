import { once } from "node:events"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { request as httpRequest, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { createRequestHandler } from "@react-router/express"
import type { RequestHandler } from "express"
import * as fc from "fast-check"
import type { ServerBuild } from "react-router"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { basicHeader } from "./_headers"
import { createApp } from "./app"
import type { BasicAuth } from "./settings"

const ON: BasicAuth = { enabled: true, user: "media", password: "open sesame" }
const OFF: BasicAuth = { enabled: false }
const CREDENTIALS = { Authorization: basicHeader("media", "open sesame") }

const CHALLENGE = "Basic realm=\"MeDIA\", charset=\"UTF-8\""
const REFUSAL = "The web server requires a user name and a password.\n"

const ASSET = "console.log(\"the script of the page\")\n"
const ICON = "the icon of the page\n"
const PAGE = "the page of the app\n"

/** The requests without a body: a file with a hash in the name, a file without a hash, and paths of the app. */
const REQUESTS: [string, string][] = [
  ["GET", "/assets/entry-1a2b3c.js"],
  ["GET", "/favicon.ico"],
  ["GET", "/"],
  ["GET", "/patients?v.sex=Male"],
  ["HEAD", "/patients"],
  ["POST", "/tsv/samples"],
  ["PUT", "/patients"],
  ["DELETE", "/patients"],
  ["OPTIONS", "/patients"],
  ["GET", "/a/path/without/a/route"],
  ["GET", "/assets/"],
  ["GET", "/assets/no-such-file.js"],
]

interface Running {
  origin: string
  /** The requests that the handler of the app received. */
  handled: string[]
  /** The lines that the web server wrote to the log. */
  log: string[]
}

let dir: string
let servers: Server[]

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "media-server-"))
  mkdirSync(join(dir, "assets"))
  writeFileSync(join(dir, "assets/entry-1a2b3c.js"), ASSET)
  writeFileSync(join(dir, "favicon.ico"), ICON)
  servers = []
})

afterEach(async () => {
  for (const server of servers) {
    server.closeAllConnections()
    server.close()
    await once(server, "close")
  }
  rmSync(dir, { recursive: true, force: true })
})

/**
 * Starts the web server on a free port, with a handler of the test in place of the
 * app. The handler answers with a page, like the app does for a path without a file.
 */
async function start(basicAuth: BasicAuth, answer?: RequestHandler): Promise<Running> {
  const handled: string[] = []
  const log: string[] = []
  const handler: RequestHandler = (request, response, next) => {
    handled.push(`${request.method} ${request.originalUrl}`)
    if (answer === undefined) response.type("text/plain").send(PAGE)
    else void answer(request, response, next)
  }
  const server = createApp({ basicAuth, clientDirectory: dir, handler, log: (line) => log.push(line) }).listen(0, "127.0.0.1")
  servers.push(server)
  await once(server, "listening")
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, handled, log }
}

/**
 * Sends a request with the path as it is. `fetch` removes `..` and `.` from a path
 * before it sends the request, so `fetch` cannot send these paths.
 */
function sendRaw(origin: string, method: string, path: string, headers: Record<string, string>): Promise<{ status: number, challenge: string | undefined, text: string }> {
  return new Promise((resolve, reject) => {
    const request = httpRequest(origin, { method, path, headers, agent: false }, (response) => {
      let text = ""
      response.setEncoding("utf8")
      response.on("data", (chunk: string) => text += chunk)
      response.on("end", () => {
        resolve({ status: response.statusCode ?? 0, challenge: response.headers["www-authenticate"], text })
      })
    })
    request.on("error", reject)
    request.end()
  })
}

/** A method and a path of a request: also a path with `..`, with an encoded slash, with a text that is not an encoded character, and with a query. */
const anyRequest = fc.tuple(
  fc.constantFrom("GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"),
  fc.array(fc.constantFrom("/", "//", "assets", "entry-1a2b3c.js", "favicon.ico", "patients", "tsv", "..", ".", "%2e%2e", "%2E", "%2f", "%5c", "\\", "%00", "%zz", "%", ";", "?", "&", "=", "a", "Z", "~", "*", ":", "@", "http:"), { maxLength: 8 }).map((parts) => `/${parts.join("")}`),
)

describe("the web server with the Basic authentication", () => {
  it.each(REQUESTS)("answers %s %s without credentials with the status 401 and the challenge, and with nothing of a file or of the app", async (method, path) => {
    const { origin, handled, log } = await start(ON)
    const response = await fetch(origin + path, { method, redirect: "manual" })
    expect(response.status).toBe(401)
    expect(response.headers.get("www-authenticate")).toBe(CHALLENGE)
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8")
    expect(await response.text()).toBe(method === "HEAD" ? "" : REFUSAL)
    expect(handled).toEqual([])
    expect(log).toEqual([])
  })

  it.each([
    ["another password", basicHeader("media", "open sesam")],
    ["another user name", basicHeader("medi", "open sesame")],
    ["the credentials with another scheme", CREDENTIALS.Authorization.replace("Basic", "Bearer")],
    ["an empty header", ""],
  ])("answers a request for a file and a request for the app with %s with the status 401", async (_name, header) => {
    const { origin, handled } = await start(ON)
    for (const path of ["/assets/entry-1a2b3c.js", "/favicon.ico", "/patients"]) {
      const response = await fetch(origin + path, { headers: { Authorization: header } })
      expect(response.status).toBe(401)
      expect(await response.text()).toBe(REFUSAL)
    }
    expect(handled).toEqual([])
  })

  it("answers every method and every path without credentials with the status 401, and never with the status 401 with the credentials", async () => {
    const { origin, handled } = await start(ON)
    await fc.assert(fc.property(anyRequest, async ([method, path]) => {
      expect(await sendRaw(origin, method, path, {})).toEqual({ status: 401, challenge: CHALLENGE, text: method === "HEAD" ? "" : REFUSAL })
      expect(handled).toEqual([])
      const accepted = await sendRaw(origin, method, path, CREDENTIALS)
      expect(accepted.status).not.toBe(401)
      expect(accepted.challenge).toBeUndefined()
      handled.length = 0
    }))
  })

  it("answers a request without credentials and with a large body with the status 401", async () => {
    const { origin, handled } = await start(ON)
    const response = await fetch(`${origin}/tsv/samples`, { method: "POST", body: "x".repeat(8 * 2 ** 20) })
    expect(response.status).toBe(401)
    expect(await response.text()).toBe(REFUSAL)
    expect(handled).toEqual([])
  })

  it("answers the requests with the credentials: a file from the directory, and every other path from the app", async () => {
    const { origin, handled } = await start(ON)
    const answers: [number, string][] = []
    for (const [method, path] of REQUESTS) {
      const response = await fetch(origin + path, { method, headers: CREDENTIALS, redirect: "manual" })
      expect(response.headers.get("www-authenticate")).toBeNull()
      answers.push([response.status, await response.text()])
    }
    expect(answers).toEqual([
      [200, ASSET],
      [200, ICON],
      [200, PAGE],
      [200, PAGE],
      [200, ""],
      [200, PAGE],
      [200, PAGE],
      [200, PAGE],
      [200, PAGE],
      [200, PAGE],
      [200, PAGE],
      [200, PAGE],
    ])
    expect(handled).toEqual(REQUESTS.slice(2).map(([method, path]) => `${method} ${path}`))
  })
})

describe("the web server without the Basic authentication", () => {
  it.each([
    ["without credentials", {}],
    ["with credentials", CREDENTIALS],
    ["with a header that is not credentials", { Authorization: "x" }],
  ])("answers every request %s, and does not ask for credentials", async (_name, headers: Record<string, string>) => {
    const { origin, handled } = await start(OFF)
    const answers: [number, string][] = []
    for (const [method, path] of REQUESTS) {
      const response = await fetch(origin + path, { method, headers, redirect: "manual" })
      expect(response.headers.get("www-authenticate")).toBeNull()
      answers.push([response.status, await response.text()])
    }
    expect(answers.slice(0, 3)).toEqual([[200, ASSET], [200, ICON], [200, PAGE]])
    expect(answers.map(([status]) => status)).toEqual(REQUESTS.map(() => 200))
    expect(handled).toEqual(REQUESTS.slice(2).map(([method, path]) => `${method} ${path}`))
  })
})

describe("the web server", () => {
  it("lets a browser keep a file in assets/ for a year, and makes a browser ask again for another file", async () => {
    const { origin } = await start(OFF)
    expect((await fetch(`${origin}/assets/entry-1a2b3c.js`)).headers.get("cache-control")).toBe("public, max-age=31536000, immutable")
    expect((await fetch(`${origin}/favicon.ico`)).headers.get("cache-control")).toBe("public, max-age=0")
  })

  it.each(["application/json", "application/x-www-form-urlencoded", "text/plain"])("gives the app the whole body of a request of 8 MiB with the type %s", async (type) => {
    const sizes: number[] = []
    const { origin } = await start(ON, async (request, response) => {
      let size = 0
      for await (const chunk of request) size += (chunk as Buffer).length
      sizes.push(size)
      response.send("read")
    })
    // The body of the form of a TSV export, and the body of a request for a result, have the ids of all selected rows.
    const body = type === "application/json" ? JSON.stringify({ rows: "x".repeat(8 * 2 ** 20) }) : `body=${"x".repeat(8 * 2 ** 20)}`
    const response = await fetch(`${origin}/tsv/samples`, { method: "POST", headers: { ...CREDENTIALS, "Content-Type": type }, body })
    expect([response.status, await response.text()]).toEqual([200, "read"])
    expect(sizes).toEqual([body.length])
  })

  it("compresses an answer of the app and a file for a client that accepts gzip, and not for another client", async () => {
    const tsv = "patientId\tsampleId\n".repeat(5000)
    writeFileSync(join(dir, "assets/large-4d5e6f.js"), ASSET.repeat(1000))
    const { origin } = await start(OFF, (_request, response) => {
      response.type("text/tab-separated-values").send(tsv)
    })
    for (const [path, content] of [["/tsv/samples", tsv], ["/assets/large-4d5e6f.js", ASSET.repeat(1000)]] as const) {
      const compressed = await fetch(origin + path, { headers: { "Accept-Encoding": "gzip" } })
      expect(compressed.headers.get("content-encoding")).toBe("gzip")
      expect(await compressed.text()).toBe(content)
      const plain = await fetch(origin + path, { headers: { "Accept-Encoding": "identity" } })
      expect(plain.headers.get("content-encoding")).toBeNull()
      expect(await plain.text()).toBe(content)
    }
  })

  it("writes one line to the log for a request that the app answers, and no line for a file", async () => {
    const { origin, log } = await start(OFF)
    await (await fetch(`${origin}/assets/entry-1a2b3c.js`)).text()
    await (await fetch(`${origin}/favicon.ico`)).text()
    await (await fetch(`${origin}/patients?v.sex=Male`)).text()
    expect(log).toEqual([expect.stringMatching(/^GET \/patients\?v\.sex=Male 200 [0-9]+ - [0-9.]+ ms\n$/) as unknown])
  })

  it("does not tell the name of the server software in a header", async () => {
    const { origin } = await start(OFF)
    expect((await fetch(`${origin}/patients`)).headers.get("x-powered-by")).toBeNull()
  })
})

/** A build of the app with one route, whose answer is the text in many parts, like the answer to a request for a TSV export. */
function buildOf(parts: number, part: string): ServerBuild {
  const loader = () => new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      const bytes = new TextEncoder().encode(part)
      for (let index = 0; index < parts; index++) controller.enqueue(bytes)
      controller.close()
    },
  }), { headers: { "Content-Type": "text/tab-separated-values; charset=utf-8" } })
  return {
    assetsBuildDirectory: "",
    publicPath: "/",
    basename: "/",
    future: {},
    ssr: true,
    isSpaMode: false,
    prerender: [],
    routeDiscovery: { mode: "initial" },
    assets: { version: "1", url: "", entry: { module: "", imports: [] }, routes: {} },
    entry: { module: { default: () => new Response("page") } },
    routes: { root: { id: "root", path: "", module: { loader } } },
  } as unknown as ServerBuild
}

describe("the web server with the request handler of React Router", () => {
  it.each(["identity", "gzip", "br"])("sends a large answer in many parts with the encoding %s, without a warning of Node.js in the log", async (encoding) => {
    const warnings: string[] = []
    const listen = (warning: Error) => warnings.push(`${warning.name}: ${warning.message}`)
    process.on("warning", listen)
    try {
      const part = "patientId\tsampleId\n".repeat(5000)
      const { origin } = await start(OFF, createRequestHandler({ build: buildOf(100, part), mode: "production" }))
      const response = await fetch(origin, { headers: { "Accept-Encoding": encoding } })
      expect(response.headers.get("content-encoding")).toBe(encoding === "identity" ? null : encoding)
      expect(await response.text()).toBe(part.repeat(100))
      expect(warnings).toEqual([])
    } finally {
      process.off("warning", listen)
    }
  })
})
