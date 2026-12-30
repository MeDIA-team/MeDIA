import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

const ROOT = join(import.meta.dirname, "..")

function read(name: string): string {
  return readFileSync(join(ROOT, name), "utf8")
}

describe("the image of the e2e service in compose.dev.yml", () => {
  it("has the version of @playwright/test in package-lock.json as the tag", () => {
    const lock = JSON.parse(read("package-lock.json")) as { packages: Record<string, { version?: string } | undefined> }
    const locked = lock.packages["node_modules/@playwright/test"]?.version
    const tag = /^ {4}image: mcr\.microsoft\.com\/playwright:v(\S+)-noble$/m.exec(read("compose.dev.yml"))?.[1]
    expect(locked).toMatch(/^\d+\.\d+\.\d+$/)
    expect(tag).toBe(locked)
  })
})

describe("the port of the app in the container", () => {
  it("is the same for the dev server, the production server, the published port, and the e2e service", () => {
    const ports = {
      devServer: /^ {4}port: (\d+),$/m.exec(read("vite.config.ts"))?.[1],
      productionServer: /^ {4}PORT=(\d+) \\$/m.exec(read("Dockerfile"))?.[1],
      published: /^ {6}- "\$\{MEDIA_BIND_HOST:-[^}]+\}:\$\{MEDIA_PORT:-[^}]+\}:(\d+)"$/m.exec(read("compose.yml"))?.[1],
      e2e: /^ {6}MEDIA_E2E_BASE_URL: \$\{MEDIA_E2E_BASE_URL:-http:\/\/localhost:(\d+)\}$/m.exec(read("compose.dev.yml"))?.[1],
    }
    expect(ports.devServer).toMatch(/^\d+$/)
    expect(ports).toEqual({
      devServer: ports.devServer,
      productionServer: ports.devServer,
      published: ports.devServer,
      e2e: ports.devServer,
    })
  })
})

describe("the variables of the Basic authentication", () => {
  it("reach the web server: compose.yml gives the app container each variable that the web server reads", () => {
    const names = new Set([...read("server/settings.ts").matchAll(/\benv\.(BASIC_[A-Z_]+)/g)].map((match) => match[1] ?? ""))
    expect([...names].sort()).toEqual(["BASIC_AUTH_PASS", "BASIC_AUTH_USER", "BASIC_ENABLED"])
    const given = [...read("compose.yml").matchAll(/^ {6}(BASIC_[A-Z_]+): \$\{(BASIC_[A-Z_]+):-\}$/gm)].map((match) => [match[1], match[2]])
    expect(given.sort()).toEqual([...names].sort().map((name) => [name, name]))
  })

  it("reach the end-to-end tests: compose.dev.yml gives the e2e service each variable of the credentials that the tests read", () => {
    const names = new Set([...read("tests/e2e/_instance.ts").matchAll(/\benv\.(MEDIA_E2E_BASIC_[A-Z_]+)/g)].map((match) => match[1] ?? ""))
    expect([...names].sort()).toEqual(["MEDIA_E2E_BASIC_PASS", "MEDIA_E2E_BASIC_USER"])
    const given = [...read("compose.dev.yml").matchAll(/^ {6}(MEDIA_E2E_BASIC_[A-Z_]+): \$\{(MEDIA_E2E_BASIC_[A-Z_]+):-\}$/gm)].map((match) => [match[1], match[2]])
    expect(given.sort()).toEqual([...names].sort().map((name) => [name, name]))
  })
})

describe("the app image of a release", () => {
  it("has the same name in compose.yml, in the script of the release files, and in the release workflow", () => {
    const names = {
      compose: /^ {4}image: (\S+):dev$/m.exec(read("compose.yml"))?.[1],
      script: /^IMAGE_NAME="(\S+)"$/m.exec(read("bin/release_assets.sh"))?.[1],
      workflow: /^ {6}IMAGE_NAME: (\S+)$/m.exec(read(".github/workflows/release.yml"))?.[1],
    }
    expect(names.compose).toMatch(/^[a-z0-9./_-]+$/)
    expect(names).toEqual({ compose: names.compose, script: names.compose, workflow: names.compose })
  })

  it("is the stage that compose.yml builds: the release workflow builds the same stage", () => {
    const stages = {
      compose: /^ {6}target: (\S+)$/m.exec(read("compose.yml"))?.[1],
      workflow: /^ {12}--target (\S+) \\$/m.exec(read(".github/workflows/release.yml"))?.[1],
    }
    expect(stages.compose).toMatch(/^[a-z-]+$/)
    expect(stages).toEqual({ compose: stages.compose, workflow: stages.compose })
  })
})

describe("the address on the host on which compose.yml publishes the app", () => {
  it("is the loopback address and the port 8080 without a setting, because the app has no authentication without a setting", () => {
    const defaults = /^ {6}- "\$\{MEDIA_BIND_HOST:-([^}]+)\}:\$\{MEDIA_PORT:-([^}]+)\}:\d+"$/m.exec(read("compose.yml"))?.slice(1)
    expect(defaults).toEqual(["127.0.0.1", "8080"])
  })
})
