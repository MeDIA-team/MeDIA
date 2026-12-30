import { execFile, spawn } from "node:child_process"
import { once } from "node:events"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { exampleConfig } from "../app/data-files/_config"

const ROOT = join(import.meta.dirname, "..")

let dir: string
let configPath: string
let entryPath: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "media-data-validate-"))
  configPath = join(dir, "config.json")
  entryPath = join(dir, "data.jsonl")
  writeFileSync(configPath, JSON.stringify(exampleConfig()))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

/** Runs the command with `npm run` at the root of the repository. The two files are in another directory. */
function run(args: string[]): Promise<{ status: number, stdout: string, stderr: string }> {
  return new Promise((resolve) => {
    execFile("npm", ["run", "--silent", "data:validate", "--", ...args], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({ status: error === null ? 0 : Number(error.code), stdout, stderr })
    })
  })
}

describe("npm run data:validate", () => {
  it("ends with the status 0 and writes the counts if the two files have no error", async () => {
    writeFileSync(entryPath, JSON.stringify({ patientId: "P1", sampleId: "S1", dataType: "bloodTest" }) + "\n")
    expect(await run([configPath, entryPath])).toEqual({
      status: 0,
      stdout: "The two files have no error: 1 data entry, 1 sample, 1 patient.\n",
      stderr: "",
    })
  })

  it("ends with the status 1 and writes every error, also if the output is larger than the buffer of a pipe", async () => {
    const lines = 20000
    writeFileSync(entryPath, `${JSON.stringify({ patientId: "P1", sampleId: "S1", dataType: "genome" })}\n`.repeat(lines))
    const result = await run([configPath, entryPath])
    const written = result.stdout.split("\n")
    expect(result.status).toBe(1)
    expect(written.length).toBe(lines + 2)
    expect(written[0]).toBe(`${entryPath}:1: The data type "genome" is not in the config file.`)
    expect(written[lines - 1]).toBe(`${entryPath}:${lines}: The data type "genome" is not in the config file.`)
    expect(written[lines]).toBe(`${lines} errors in ${entryPath}.`)
  })

  it.each([
    ["0", "no error", "bloodTest", 0],
    ["1", "errors", "genome", 1],
  ])("ends with the status %s and writes nothing to the standard error if the output is closed and the files have %s", async (_status, _name, dataType, status) => {
    writeFileSync(entryPath, `${JSON.stringify({ patientId: "P1", sampleId: "S1", dataType })}\n`.repeat(20000))
    const child = spawn(join(ROOT, "node_modules/.bin/tsx"), [join(ROOT, "scripts/data-validate.ts"), configPath, entryPath], { stdio: ["ignore", "pipe", "pipe"] })
    child.stdout.destroy()
    let stderr = ""
    child.stderr.setEncoding("utf8").on("data", (text: string) => {
      stderr += text
    })
    await once(child, "close")
    expect({ status: child.exitCode, stderr }).toEqual({ status, stderr: "" })
  })

  it.each([
    ["no argument", []],
    ["one argument", ["config.json"]],
    ["three arguments", ["config.json", "data.jsonl", "more"]],
  ])("ends with the status 1 and writes the usage for %s", async (_name, args) => {
    expect(await run(args)).toEqual({
      status: 1,
      stdout: "",
      stderr: "Usage: npm run data:validate -- <config file> <entry file>\n",
    })
  })
})
