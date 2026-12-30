import { execFile } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { validateFiles } from "../app/data-files/validate.server"

import { EXAMPLE_CONFIG, exampleEntries } from "./example-data"

const ROOT = join(import.meta.dirname, "..")

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "media-example-data-"))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

/** Runs the script with `npx tsx` at the root of the repository. */
function run(args: string[]): Promise<{ status: number, stdout: string, stderr: string }> {
  return new Promise((resolve) => {
    execFile("npx", ["tsx", "tests/example-data.ts", ...args], { cwd: ROOT }, (error, stdout, stderr) => {
      resolve({ status: error === null ? 0 : Number(error.code), stdout, stderr })
    })
  })
}

describe("tests/example-data.ts", () => {
  it("writes a config file and an entry file that the checks of the load command accept", async () => {
    const out = join(dir, "new", "directory")
    expect(await run([out, "40", "7"])).toMatchObject({ status: 0, stderr: "" })
    const lines: string[] = []
    const valid = await validateFiles(join(out, "config.json"), join(out, "data.jsonl"), (line) => {
      lines.push(line)
    })
    expect(lines).toHaveLength(1)
    expect(valid?.summary.patients).toBe(40)
    expect(valid?.config).toEqual(EXAMPLE_CONFIG)
  })

  it("writes the data entries that exampleEntries gives for the number of patients and the seed", async () => {
    await run([dir, "40", "7"])
    const written = readFileSync(join(dir, "data.jsonl"), "utf8")
    const lines = (seed: number) => [...exampleEntries(40, seed)].map((entry) => JSON.stringify(entry) + "\n").join("")
    expect(written).toBe(lines(7))
    expect(written).not.toBe(lines(8))
  })

  it("has the cases that the app handles: an unknown value as null and as an absent key, and a sample with two values of a field", () => {
    const entries = [...exampleEntries(300, 1)]
    expect(entries.some((entry) => entry.sex === null)).toBe(true)
    expect(entries.some((entry) => !Object.hasOwn(entry, "sex"))).toBe(true)
    const diseases = Map.groupBy(entries, (entry) => entry.sampleId)
    expect([...diseases.values()].some((group) => new Set(group.map((entry) => entry.disease ?? null).filter((disease) => disease !== null)).size > 1)).toBe(true)
  })

  it.each([
    ["no argument", []],
    ["0 patients", ["out", "0"]],
    ["a seed that is not a number", ["out", "10", "x"]],
    ["one argument too many", ["out", "10", "1", "2"]],
  ])("ends with the status 1 and writes the usage for %s", async (_name, args) => {
    expect(await run(args.map((arg) => (arg === "out" ? dir : arg)))).toEqual({
      status: 1,
      stdout: "",
      stderr: "Usage: npx tsx tests/example-data.ts <output directory> [<number of patients> [<seed>]]\n",
    })
  })
})
