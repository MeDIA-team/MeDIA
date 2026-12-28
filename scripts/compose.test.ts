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
