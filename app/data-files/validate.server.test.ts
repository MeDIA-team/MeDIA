import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { exampleConfig } from "./_config"
import { validateFiles } from "./validate.server"

let dir: string
let configPath: string
let entryPath: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "media-validate-"))
  configPath = join(dir, "config.json")
  entryPath = join(dir, "data.jsonl")
  writeFileSync(configPath, JSON.stringify(exampleConfig()))
  writeFileSync(entryPath, [
    { patientId: "P1", sampleId: "S1", dataType: "bloodTest", age: 34 },
    { patientId: "P1", sampleId: "S1", dataType: "16sSequencing" },
    { patientId: "P2", sampleId: "S2", dataType: "bloodTest" },
  ].map((entry) => JSON.stringify(entry)).join("\n") + "\n")
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

async function validate() {
  const lines: string[] = []
  const result = await validateFiles(configPath, entryPath, (line) => {
    lines.push(line)
  })
  return { result, lines }
}

describe("validateFiles", () => {
  it("returns the config and the counts, and writes the counts, if the two files have no error", async () => {
    expect(await validate()).toEqual({
      result: { config: exampleConfig(), summary: { lines: 3, errors: 0, samples: 2, patients: 2 } },
      lines: ["The two files have no error: 3 data entries, 2 samples, 2 patients."],
    })
  })

  it("writes the singular form for one data entry, one sample, and one patient", async () => {
    writeFileSync(entryPath, JSON.stringify({ patientId: "P1", sampleId: "S1", dataType: "bloodTest" }))
    expect((await validate()).lines).toEqual(["The two files have no error: 1 data entry, 1 sample, 1 patient."])
  })

  it("writes each error of the entry file with the path and the number of the line, and returns null", async () => {
    writeFileSync(entryPath, [
      JSON.stringify({ patientId: "P1", sampleId: "S1", dataType: "bloodTest" }),
      JSON.stringify({ patientId: "P1", sampleId: "S1", dataType: "genome", age: "34" }),
      "",
    ].join("\n") + "\n")
    expect(await validate()).toEqual({
      result: null,
      lines: [
        `${entryPath}:2: The data type "genome" is not in the config file.`,
        `${entryPath}:2: "age" is not an integer from -9007199254740991 to 9007199254740991.`,
        `${entryPath}:3: The line is empty.`,
        `3 errors in ${entryPath}.`,
      ],
    })
  })

  it("writes each error of the config file with the path, and does not check the entry file", async () => {
    const config = exampleConfig()
    config.filter.fields.push({ id: "sex", label: "Sex", type: "string" })
    writeFileSync(configPath, JSON.stringify(config))
    writeFileSync(entryPath, "not JSON\n")
    expect(await validate()).toEqual({
      result: null,
      lines: [
        `${configPath}: The id "sex" is in filter.fields 2 times.`,
        `1 error in ${configPath}.`,
        `The command did not check ${entryPath}, because ${configPath} has an error.`,
      ],
    })
  })

  it.each([
    ["is not JSON", "{\"filter\": ", "The file is not valid JSON."],
    ["is empty", "", "The file is not valid JSON."],
    ["is not UTF-8", new Uint8Array([0x7b, 0x22, 0x93, 0xfa, 0x22, 0x3a, 0x31, 0x7d]), "The file is not valid UTF-8."],
  ])("reports a config file that %s", async (_name, content, reason) => {
    writeFileSync(configPath, content)
    expect(await validate()).toEqual({
      result: null,
      lines: [`${configPath}: ${reason}`, `The command did not check ${entryPath}, because ${configPath} has an error.`],
    })
  })

  it("reports a config file that does not exist, and a config file that is a directory", async () => {
    rmSync(configPath)
    expect((await validate()).lines[0]).toBe(`${configPath}: The file does not exist.`)
    mkdirSync(configPath)
    expect(await validate()).toEqual({
      result: null,
      lines: [`${configPath}: The path is a directory.`, `The command did not check ${entryPath}, because ${configPath} has an error.`],
    })
  })

  it("reports an entry file that does not exist, and an entry file that is a directory", async () => {
    rmSync(entryPath)
    expect(await validate()).toEqual({ result: null, lines: [`${entryPath}: The file does not exist.`] })
    mkdirSync(entryPath)
    expect(await validate()).toEqual({ result: null, lines: [`${entryPath}: The path is a directory.`] })
  })

  it("reports another failure to read a file with the code of the failure", async () => {
    // A path below a file is not a file and not a directory.
    configPath = join(entryPath, "config.json")
    expect((await validate()).lines[0]).toBe(`${configPath}: The command cannot read the file (ENOTDIR).`)
  })

  it("calls start one time with the config, and gives each data entry to the function that start returns", async () => {
    const calls: unknown[] = []
    const result = await validateFiles(configPath, entryPath, () => undefined, (config) => {
      calls.push(config)
      return (entry, line) => {
        calls.push([line, entry.dataType])
      }
    })
    expect(result).not.toBeNull()
    expect(calls).toEqual([exampleConfig(), [1, "bloodTest"], [2, "16sSequencing"], [3, "bloodTest"]])
  })

  it("does not call start if the config file has an error", async () => {
    writeFileSync(configPath, "{}")
    let started = false
    await validateFiles(configPath, entryPath, () => undefined, () => {
      started = true
      return () => undefined
    })
    expect(started).toBe(false)
  })

  it("rejects with the error of the function that receives the entries, and does not report the error as an error of the file", async () => {
    const lines: string[] = []
    const failure = new Error("the disk is full")
    await expect(validateFiles(configPath, entryPath, (line) => {
      lines.push(line)
    }, () => () => {
      throw failure
    })).rejects.toBe(failure)
    expect(lines).toEqual([])
  })

  it("waits for the function that writes a line before the next line", async () => {
    writeFileSync(entryPath, "a\nb\nc\n")
    const order: string[] = []
    await validateFiles(configPath, entryPath, async () => {
      order.push("start")
      await new Promise((resolve) => setTimeout(resolve, 5))
      order.push("end")
    })
    // Three lines with an error, and the line with the number of errors.
    expect(order).toEqual(["start", "end", "start", "end", "start", "end", "start", "end"])
  })
})
