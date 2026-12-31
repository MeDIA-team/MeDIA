import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { writeFile } from "node:fs/promises"
import { availableParallelism, tmpdir } from "node:os"
import { join } from "node:path"

import { DuckDBInstance } from "@duckdb/node-api"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { exampleConfig } from "../data-files/_config"
import type { Config } from "../data-files/config"

import { readDatabase, type DatabaseContent } from "./_database"
import { expectedContent } from "./_expected"
import { loadFiles } from "./load.server"

let dir: string
let configPath: string
let entryPath: string
let databasePath: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "media-load-"))
  configPath = join(dir, "config.json")
  entryPath = join(dir, "data.jsonl")
  databasePath = join(dir, "media.duckdb")
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

function writeFiles(config: Config, entries: readonly unknown[]): void {
  writeFileSync(configPath, JSON.stringify(config))
  writeFileSync(entryPath, entries.map((entry) => JSON.stringify(entry) + "\n").join(""))
}

async function load(): Promise<{ loaded: boolean, lines: string[] }> {
  const lines: string[] = []
  const loaded = await loadFiles(configPath, entryPath, databasePath, (line) => {
    lines.push(line)
  })
  return { loaded, lines }
}

/** Waits until the condition is true. The test fails with a timeout if the condition stays false. */
async function waitUntil(condition: () => boolean): Promise<void> {
  while (!condition()) await new Promise((resolve) => setTimeout(resolve, 5))
}

const ENTRIES = [
  { patientId: "P1", sampleId: "S1", dataType: "bloodTest", sex: "female", age: 34, samplingDate: "2020-04-01", IgE: 1200.5, note: "a\tb" },
  { patientId: "P1", sampleId: "S1", dataType: "16sSequencing", sex: "female", age: 35, filepath: "/data/S1.fastq.gz", paired: true },
  { patientId: "P1", sampleId: "S1", dataType: "16sSequencing", sex: null, filepath: "/data/S1_2.fastq.gz", paired: true },
  { patientId: "P1", sampleId: "S2", dataType: "bloodTest", age: 9, IgE: 1200.5 },
  { patientId: "P2", sampleId: "S3", dataType: "bloodTest" },
]

/** The rows for `exampleConfig()` and `ENTRIES`. The fields `sex`, `age`, and `samplingDate` are the columns `f0`, `f1`, and `f2`. */
const CONTENT: DatabaseContent = {
  tables: ["load", "meta", "meta_field", "patient", "sample"],
  load: [{ format: 1, config: JSON.stringify(exampleConfig()) }],
  sample: [
    { patient_id: "P1", sample_id: "S1", f0: ["female"], f1: ["34", "35"], f2: ["2020-04-01"], data_types: ["16sSequencing", "bloodTest"] },
    { patient_id: "P1", sample_id: "S2", f0: [], f1: ["9"], f2: [], data_types: ["bloodTest"] },
    { patient_id: "P2", sample_id: "S3", f0: [], f1: [], f2: [], data_types: ["bloodTest"] },
  ],
  patient: [
    { patient_id: "P1", sample_ids: ["S1", "S2"], f0: ["female"], f1: ["9", "34", "35"], f2: ["2020-04-01"], data_types: ["16sSequencing", "bloodTest"], samples: "2" },
    { patient_id: "P2", sample_ids: ["S3"], f0: [], f1: [], f2: [], data_types: ["bloodTest"], samples: "1" },
  ],
  meta: [
    { patient_id: "P1", sample_id: "S1", data_type: "16sSequencing", key: "filepath", value: "/data/S1.fastq.gz" },
    { patient_id: "P1", sample_id: "S1", data_type: "16sSequencing", key: "filepath", value: "/data/S1_2.fastq.gz" },
    { patient_id: "P1", sample_id: "S1", data_type: "16sSequencing", key: "paired", value: "true" },
    { patient_id: "P1", sample_id: "S1", data_type: "bloodTest", key: "IgE", value: "1200.5" },
    { patient_id: "P1", sample_id: "S2", data_type: "bloodTest", key: "IgE", value: "1200.5" },
    { patient_id: "P1", sample_id: "S1", data_type: "bloodTest", key: "note", value: "a\tb" },
  ],
  metaField: [
    { data_type: "16sSequencing", key: "filepath" },
    { data_type: "16sSequencing", key: "paired" },
    { data_type: "bloodTest", key: "IgE" },
    { data_type: "bloodTest", key: "note" },
  ],
}

const OTHER_ENTRIES = [{ patientId: "P9", sampleId: "S9", dataType: "metagenomeSequencing", sex: "male", depth: 30 }]

describe("loadFiles", () => {
  it("writes the config, the samples, the patients, and the meta fields of the data entries", async () => {
    writeFiles(exampleConfig(), ENTRIES)
    expect(await load()).toEqual({
      loaded: true,
      lines: ["The two files have no error: 5 data entries, 3 samples, 2 patients.", `Loaded the two files into ${databasePath}.`],
    })
    expect(await readDatabase(databasePath)).toEqual(CONTENT)
    expect(readdirSync(dir).sort()).toEqual(["config.json", "data.jsonl", "media.duckdb"])
  })

  it("has a test helper that expects the same rows as the rows above", () => {
    expect(expectedContent(exampleConfig(), ENTRIES, 1)).toEqual(CONTENT)
  })

  it("creates the directory of the database file if the directory does not exist", async () => {
    writeFiles(exampleConfig(), ENTRIES)
    databasePath = join(dir, "data", "deep", "media.duckdb")
    expect((await load()).loaded).toBe(true)
    expect(await readDatabase(databasePath)).toEqual(CONTENT)
  })

  it("writes tables without rows for an entry file without lines", async () => {
    writeFiles(exampleConfig(), [])
    expect((await load()).loaded).toBe(true)
    expect(await readDatabase(databasePath)).toEqual(expectedContent(exampleConfig(), [], 1))
  })

  it("replaces all rows: a data entry that is not in the entry file does not stay", async () => {
    writeFiles(exampleConfig(), ENTRIES)
    await load()
    writeFiles(exampleConfig(), OTHER_ENTRIES)
    expect((await load()).loaded).toBe(true)
    expect(await readDatabase(databasePath)).toEqual(expectedContent(exampleConfig(), OTHER_ENTRIES, 1))
  })

  it("writes the same rows if the command loads the same two files again", async () => {
    writeFiles(exampleConfig(), ENTRIES)
    await load()
    expect((await load()).loaded).toBe(true)
    expect(await readDatabase(databasePath)).toEqual(CONTENT)
  })

  it("writes no database file if the entry file has an error and no database file exists", async () => {
    writeFiles(exampleConfig(), [...ENTRIES, { patientId: "P1", sampleId: "S1", dataType: "genome" }])
    expect(await load()).toEqual({
      loaded: false,
      lines: [
        `${entryPath}:6: The data type "genome" is not in the config file.`,
        `1 error in ${entryPath}.`,
        `The command did not change ${databasePath}.`,
      ],
    })
    expect(readdirSync(dir).sort()).toEqual(["config.json", "data.jsonl"])
  })

  it("does not change the database file if the entry file has an error", async () => {
    writeFiles(exampleConfig(), ENTRIES)
    await load()
    const before = readFileSync(databasePath)
    writeFiles(exampleConfig(), [...OTHER_ENTRIES, { patientId: "", sampleId: "S1", dataType: "bloodTest" }])
    expect((await load()).loaded).toBe(false)
    expect(readFileSync(databasePath).equals(before)).toBe(true)
    expect(readdirSync(dir).sort()).toEqual(["config.json", "data.jsonl", "media.duckdb"])
  })

  it("does not change the database file if the config file has an error", async () => {
    writeFiles(exampleConfig(), ENTRIES)
    await load()
    const before = readFileSync(databasePath)
    writeFileSync(configPath, "{}")
    const { loaded, lines } = await load()
    expect(loaded).toBe(false)
    expect(lines.at(-1)).toBe(`The command did not change ${databasePath}.`)
    expect(readFileSync(databasePath).equals(before)).toBe(true)
    expect(readdirSync(dir).sort()).toEqual(["config.json", "data.jsonl", "media.duckdb"])
  })

  it("does not change the database file if the entry file does not exist", async () => {
    writeFiles(exampleConfig(), ENTRIES)
    await load()
    const before = readFileSync(databasePath)
    rmSync(entryPath)
    expect(await load()).toEqual({ loaded: false, lines: [`${entryPath}: The file does not exist.`, `The command did not change ${databasePath}.`] })
    expect(readFileSync(databasePath).equals(before)).toBe(true)
    expect(readdirSync(dir).sort()).toEqual(["config.json", "media.duckdb"])
  })

  it("removes the files that a load that did not finish left, and keeps the other files", async () => {
    writeFiles(exampleConfig(), ENTRIES)
    for (const name of ["media.duckdb.1234.tmp", "media.duckdb.1234.tmp.wal"]) writeFileSync(join(dir, name), "left")
    mkdirSync(join(dir, "media.duckdb.1234.tmp.tmp"))
    writeFileSync(join(dir, "media.duckdb.1234.tmp.tmp", "spill"), "left")
    const kept = ["media.duckdb.backup", "media.duckdb.old.tmp.txt", "media.duckdb.tmp.txt", "other.duckdb.1.tmp"]
    for (const name of kept) writeFileSync(join(dir, name), "keep")
    expect((await load()).loaded).toBe(true)
    expect(readdirSync(dir).sort()).toEqual(["config.json", "data.jsonl", "media.duckdb", ...kept])
  })

  it("lets a process that has the database file open read the rows of that file until the process opens the file again", async () => {
    writeFiles(exampleConfig(), ENTRIES)
    await load()
    const count = async (instance: DuckDBInstance) => {
      const connection = await instance.connect()
      try {
        return (await connection.runAndReadAll("SELECT count(*) AS samples FROM sample")).getRowObjectsJson()
      } finally {
        connection.closeSync()
      }
    }
    const before = await DuckDBInstance.create(databasePath, { access_mode: "READ_ONLY" })
    try {
      writeFiles(exampleConfig(), OTHER_ENTRIES)
      expect((await load()).loaded).toBe(true)
      expect(await count(before)).toEqual([{ samples: "3" }])
      const after = await DuckDBInstance.create(databasePath, { access_mode: "READ_ONLY" })
      try {
        expect(await count(after)).toEqual([{ samples: "1" }])
      } finally {
        after.closeSync()
      }
    } finally {
      before.closeSync()
    }
  })

  it("rejects if the function cannot replace the database file, and leaves no new file", async () => {
    writeFiles(exampleConfig(), ENTRIES)
    // A directory with a file cannot be replaced with a file.
    mkdirSync(databasePath)
    writeFileSync(join(databasePath, "file"), "keep")
    const lines: string[] = []
    await expect(loadFiles(configPath, entryPath, databasePath, (line) => {
      lines.push(line)
    })).rejects.toThrow()
    expect(lines).toEqual(["The two files have no error: 5 data entries, 3 samples, 2 patients."])
    expect(readdirSync(dir).sort()).toEqual(["config.json", "data.jsonl", "media.duckdb"])
    expect(readdirSync(databasePath)).toEqual(["file"])
  })

  it("stops a load if another load starts before the load finishes, and keeps the rows of the other load", async () => {
    writeFileSync(configPath, JSON.stringify(exampleConfig()))
    // A named pipe as the entry file: the first load waits until the test writes the lines.
    execFileSync("mkfifo", [entryPath])
    const firstLines: string[] = []
    const first = loadFiles(configPath, entryPath, databasePath, (line) => {
      firstLines.push(line)
    })
    await waitUntil(() => readdirSync(dir).some((name) => name.endsWith(".tmp")))

    const otherEntryPath = join(dir, "other-data.jsonl")
    writeFileSync(otherEntryPath, OTHER_ENTRIES.map((entry) => JSON.stringify(entry) + "\n").join(""))
    expect(await loadFiles(configPath, otherEntryPath, databasePath, () => undefined)).toBe(true)

    writeFileSync(entryPath, ENTRIES.map((entry) => JSON.stringify(entry) + "\n").join(""))
    expect(await first).toBe(false)
    expect(firstLines.at(-1)).toBe(`The load stopped, because another data:load command started. This command did not change ${databasePath}.`)
    expect(await readDatabase(databasePath)).toEqual(expectedContent(exampleConfig(), OTHER_ENTRIES, 1))
    expect(readdirSync(dir).sort()).toEqual(["config.json", "data.jsonl", "media.duckdb", "other-data.jsonl"])
  })

  it("finishes a load if another load with a file that has an error starts before the load finishes", async () => {
    writeFileSync(configPath, JSON.stringify(exampleConfig()))
    // A named pipe as the entry file: the first load waits until the test writes the lines.
    // The write is not synchronous, because a synchronous write stops the load that has not yet
    // opened the pipe.
    execFileSync("mkfifo", [entryPath])
    const first = loadFiles(configPath, entryPath, databasePath, () => undefined)
    await waitUntil(() => readdirSync(dir).some((name) => name.endsWith(".tmp")))

    expect(await loadFiles(configPath, join(dir, "absent.jsonl"), databasePath, () => undefined)).toBe(false)

    await writeFile(entryPath, ENTRIES.map((entry) => JSON.stringify(entry) + "\n").join(""))
    expect(await first).toBe(true)
    expect(await readDatabase(databasePath)).toEqual(CONTENT)
    expect(readdirSync(dir).sort()).toEqual(["config.json", "data.jsonl", "media.duckdb"])
  })

  it("keeps the new file of a load that started later, if a load that started earlier finishes first", async () => {
    writeFileSync(configPath, JSON.stringify(exampleConfig()))
    const otherEntryPath = join(dir, "other-data.jsonl")
    execFileSync("mkfifo", [entryPath])
    execFileSync("mkfifo", [otherEntryPath])
    const newFiles = () => readdirSync(dir).filter((name) => /^media\.duckdb\.[^.]+\.tmp$/.test(name)).length
    const first = loadFiles(configPath, entryPath, databasePath, () => undefined)
    await waitUntil(() => newFiles() === 1)
    const second = loadFiles(configPath, otherEntryPath, databasePath, () => undefined)
    await waitUntil(() => newFiles() === 2)

    await writeFile(entryPath, ENTRIES.map((entry) => JSON.stringify(entry) + "\n").join(""))
    expect(await first).toBe(true)
    await writeFile(otherEntryPath, OTHER_ENTRIES.map((entry) => JSON.stringify(entry) + "\n").join(""))
    expect(await second).toBe(true)
    expect(await readDatabase(databasePath)).toEqual(expectedContent(exampleConfig(), OTHER_ENTRIES, 1))
    expect(readdirSync(dir).sort()).toEqual(["config.json", "data.jsonl", "media.duckdb", "other-data.jsonl"])
  })

  it("never writes a mix of two loads that run at the same time", async () => {
    writeFiles(exampleConfig(), ENTRIES)
    const otherConfigPath = join(dir, "other-config.json")
    const otherEntryPath = join(dir, "other-data.jsonl")
    writeFileSync(otherConfigPath, JSON.stringify(exampleConfig()))
    writeFileSync(otherEntryPath, OTHER_ENTRIES.map((entry) => JSON.stringify(entry) + "\n").join(""))

    const results = await Promise.all([
      loadFiles(configPath, entryPath, databasePath, () => undefined),
      loadFiles(otherConfigPath, otherEntryPath, databasePath, () => undefined),
    ])
    expect(results).toContain(true)
    // The load that ends last decides the data. The rows are the rows of one of the two loads.
    expect([CONTENT, expectedContent(exampleConfig(), OTHER_ENTRIES, 1)]).toContainEqual(await readDatabase(databasePath))
    expect(readdirSync(dir).filter((name) => name.includes(".tmp"))).toEqual([])
    expect(existsSync(databasePath)).toBe(true)
  })

  it("stores the values of a field whose id is the name of a property that every object has", async () => {
    const config = exampleConfig()
    config.filter.fields = [
      ...config.filter.fields.slice(0, 3),
      { id: "constructor", label: "Constructor", type: "string" },
      { id: "__proto__", label: "Prototype", type: "integer" },
      { id: "toString", label: "Text", type: "date" },
    ]
    writeFileSync(configPath, JSON.stringify(config))
    // An object literal with the key `__proto__` sets the prototype, so the test writes the lines as text.
    writeFileSync(entryPath, [
      `{"patientId":"P1","sampleId":"S1","dataType":"bloodTest"}`,
      `{"patientId":"P1","sampleId":"S2","dataType":"bloodTest","constructor":"a","__proto__":3,"toString":"2020-04-01"}`,
    ].join("\n"))
    expect((await load()).loaded).toBe(true)
    const { sample, meta } = await readDatabase(databasePath)
    expect(sample).toEqual([
      { patient_id: "P1", sample_id: "S1", f0: [], f1: [], f2: [], data_types: ["bloodTest"] },
      { patient_id: "P1", sample_id: "S2", f0: ["a"], f1: ["3"], f2: ["2020-04-01"], data_types: ["bloodTest"] },
    ])
    expect(meta).toEqual([])
  })

  it("creates the database file with 40% of the memory of the container and at most two threads, so a large entry file does not use all memory", async () => {
    writeFiles(exampleConfig(), ENTRIES)
    // A container with 1.5 GiB. The web server has up to three threads with this memory.
    const memory = vi.spyOn(process, "constrainedMemory").mockReturnValue(1.5 * 2 ** 30)
    const create = vi.spyOn(DuckDBInstance, "create")
    try {
      expect((await load()).loaded).toBe(true)
      expect(create.mock.calls.map(([, options]) => options)).toEqual([{ memory_limit: "614MiB", threads: String(Math.min(2, availableParallelism())) }])
    } finally {
      create.mockRestore()
      memory.mockRestore()
    }
  })
})
