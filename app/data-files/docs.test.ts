import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { checked } from "./_entry-file"
import type { Config } from "./config"
import { checkConfig } from "./config.server"

const document = readFileSync(join(import.meta.dirname, "../../docs/data-files.md"), "utf8")
const [configExample = "", entryExample = ""] = [...document.matchAll(/^```json\n([\s\S]*?)^```$/gm)].map((match) => match[1])

describe("the examples in docs/data-files.md", () => {
  it("has a config file that follows every rule", () => {
    expect(checkConfig(JSON.parse(configExample))).toEqual([])
  })

  it("has an entry file that follows the rules of the example of the config file", async () => {
    const config = JSON.parse(configExample) as Config
    expect(await checked(entryExample, config)).toEqual({ errors: [], summary: { lines: 3, errors: 0, samples: 2, patients: 2 } })
  })
})
