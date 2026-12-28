import * as fc from "fast-check"
import { describe, expect, it } from "vitest"

import { dataSet, validConfig } from "./_arbitraries"
import { exampleConfig } from "./_config"
import { checked, cut } from "./_entry-file"
import { checkConfig } from "./config.server"

const encode = (value: string) => new TextEncoder().encode(value)
const fileOf = (entries: readonly unknown[], end: string) => entries.map((entry) => JSON.stringify(entry) + end).join("")

/** A config file with data entries that follow the rules of that config file. */
const configWithDataSet = validConfig().chain((config) => fc.tuple(fc.constant(config), dataSet(config)))

/** A line that is not a valid data entry of `exampleConfig()`, as bytes without the newline character. */
const brokenLine = fc.oneof(
  fc.constantFrom("", " ", "{", "[]", "null", "\"text\"", "{\"patientId\": \"P\", \"sampleId\": \"S\"}", "{\"patientId\": \"P\", \"sampleId\": \"S\", \"dataType\": \"microbiome\"}").map(encode),
  // A byte that is never in UTF-8, in a line that is JSON without the byte.
  fc.constant(new Uint8Array([...encode("{\"patientId\": \"P\", \"sampleId\": \"S\", \"dataType\": \"bloodTest\", \"note\": \""), 0xff, ...encode("\"}")])),
)

describe("checkConfig and checkEntryFile", () => {
  it("return no error for a config file that follows every rule and for data entries that follow the rules of that config file", async () => {
    await fc.assert(fc.property(configWithDataSet, fc.constantFrom("\n", "\r\n"), async ([config, data], end) => {
      expect(checkConfig(config)).toEqual([])
      expect(await checked(fileOf(data.entries, end), config)).toEqual({
        errors: [],
        summary: { lines: data.entries.length, errors: 0, samples: data.samples, patients: data.patients },
      })
    }))
  })
})

describe("checkEntryFile", () => {
  it("returns the same result for every way to cut the file into chunks", async () => {
    const config = exampleConfig()
    const lines = fc.array(fc.oneof(dataSet(config).map((data) => encode(fileOf(data.entries, "\n"))), brokenLine, fc.uint8Array({ maxLength: 20 })), { maxLength: 6 })
    await fc.assert(fc.property(lines, fc.array(fc.nat(2000), { maxLength: 8 }), async (parts, places) => {
      const file = new Uint8Array(parts.flatMap((part) => [...part, 0x0a]))
      expect(await checked(cut(file, places), config)).toEqual(await checked([file], config))
    }))
  })

  it("reports a broken line with the number of that line, and reports no other line", async () => {
    const config = exampleConfig()
    await fc.assert(fc.property(dataSet(config), brokenLine, fc.nat(20), async (data, broken, place) => {
      const before = data.entries.slice(0, place)
      const file = new Uint8Array([...encode(fileOf(before, "\n")), ...broken, 0x0a, ...encode(fileOf(data.entries.slice(place), "\n"))])
      const { errors, summary } = await checked([file], config)
      expect(errors.length).toBeGreaterThan(0)
      expect([...new Set(errors.map((error) => error.line))]).toEqual([before.length + 1])
      expect(summary.lines).toBe(data.entries.length + 1)
    }))
  })
})
