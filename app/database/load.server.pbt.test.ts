import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import * as fc from "fast-check"
import { describe, expect, it } from "vitest"

import { dataSet, validConfig } from "../data-files/_arbitraries"

import { readDatabase } from "./_database"
import { expectedContent } from "./_expected"
import { loadFiles } from "./load.server"
import { DATABASE_FORMAT } from "./schema"

const configWithDataSet = validConfig().chain((config) => fc.tuple(fc.constant(config), dataSet(config)))

describe("loadFiles", () => {
  it("writes, for every valid config file and entry file, the rows that a separate count of the data entries gives", async () => {
    await fc.assert(fc.property(configWithDataSet, async ([config, data]) => {
      const dir = mkdtempSync(join(tmpdir(), "media-load-pbt-"))
      try {
        const databasePath = join(dir, "media.duckdb")
        writeFileSync(join(dir, "config.json"), JSON.stringify(config))
        writeFileSync(join(dir, "data.jsonl"), data.entries.map((entry) => JSON.stringify(entry) + "\n").join(""))
        expect(await loadFiles(join(dir, "config.json"), join(dir, "data.jsonl"), databasePath, () => undefined)).toBe(true)
        expect(await readDatabase(databasePath)).toEqual(expectedContent(config, data.entries, DATABASE_FORMAT))
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    }), { numRuns: 50 })
  }, 120_000)
})
