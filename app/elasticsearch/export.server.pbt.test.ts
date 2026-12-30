import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import * as fc from "fast-check"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { dataSet, text, validConfig } from "../data-files/_arbitraries"
import { readDatabase } from "../database/_database"
import { expectedContent } from "../database/_expected"
import { loadFiles } from "../database/load.server"
import { DATABASE_FORMAT } from "../database/schema"

import { documentsOf, startElasticsearch, type TestElasticsearch } from "./_elasticsearch"
import { exportIndices } from "./export.server"

/** The `form` of a field in the config of a deployment that uses Elasticsearch. */
const form = fc.oneof(
  fc.constant({ type: "checkbox" }),
  fc.record({ type: fc.constant("chip"), logic: fc.constantFrom("OR", "AND"), boxWidth: text(), boxLabel: text() }, { requiredKeys: ["type", "logic"] }),
  fc.record({ type: fc.constant("text"), boxWidth: text() }, { requiredKeys: ["type"] }),
)

/** A config file, the `form` of each field, the data entries, and the number of data entries of one request. */
const deployment = validConfig().chain((config) => fc.record({
  config: fc.constant(config),
  forms: fc.tuple(...config.filter.fields.map(() => form)),
  data: dataSet(config),
  pageSize: fc.integer({ min: 1, max: 25 }),
}))

let elasticsearch: TestElasticsearch

beforeAll(async () => {
  elasticsearch = await startElasticsearch()
})

afterAll(async () => {
  await elasticsearch.close()
})

describe("exportIndices", () => {
  it("writes, for every config and every list of data entries in Elasticsearch, two files that the load command loads as the same config and the same data entries", async () => {
    await fc.assert(fc.property(deployment, async ({ config, forms, data, pageSize }) => {
      const stored = {
        filter: { fields: config.filter.fields.map((field, index) => ({ id: field.id, label: field.label, form: forms[index], type: field.type })) },
        selector: config.selector,
      }
      elasticsearch.indices = new Map([["config", documentsOf([stored])], ["data", documentsOf(data.entries)]])
      const dir = mkdtempSync(join(tmpdir(), "media-es-export-pbt-"))
      try {
        expect(await exportIndices(elasticsearch.url, dir, { force: false, pageSize }, () => undefined)).toBe(true)
        expect(readFileSync(join(dir, "config.json"), "utf8")).toBe(`${JSON.stringify(config, null, 2)}\n`)
        expect(readFileSync(join(dir, "data.jsonl"), "utf8")).toBe(data.entries.map((entry) => `${JSON.stringify(entry)}\n`).join(""))
        expect(elasticsearch.openContexts()).toBe(0)

        const databasePath = join(dir, "media.duckdb")
        expect(await loadFiles(join(dir, "config.json"), join(dir, "data.jsonl"), databasePath, () => undefined)).toBe(true)
        expect(await readDatabase(databasePath)).toEqual(expectedContent(config, data.entries, DATABASE_FORMAT))
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    }), { numRuns: 50 })
  }, 120_000)
})
