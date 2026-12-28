import { spawn } from "node:child_process"
import { once } from "node:events"
import { mkdtempSync, readdirSync, readlinkSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { DuckDBInstance } from "@duckdb/node-api"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { exampleConfig } from "../data-files/_config"

import { loadFiles } from "./load.server"
import { databaseFile, type Database, type DatabaseFile, type Opened } from "./open.server"
import { DATABASE_FORMAT } from "./schema"

const ROOT = join(import.meta.dirname, "..", "..")

let dir: string
let databasePath: string
let file: DatabaseFile

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "media-open-"))
  databasePath = join(dir, "media.duckdb")
  file = databaseFile(databasePath)
})

afterEach(() => {
  file.close()
  rmSync(dir, { recursive: true, force: true })
})

/** Loads one data entry for each sample id, and returns after the database file is replaced. */
async function load(sampleIds: readonly string[]): Promise<void> {
  writeFileSync(join(dir, "config.json"), JSON.stringify(exampleConfig()))
  writeFileSync(join(dir, "data.jsonl"), sampleIds.map((sampleId) => JSON.stringify({ patientId: "P1", sampleId, dataType: "bloodTest" }) + "\n").join(""))
  expect(await loadFiles(join(dir, "config.json"), join(dir, "data.jsonl"), databasePath, () => undefined)).toBe(true)
}

function ready(opened: Opened): { database: Database, release: () => void } {
  if (opened.status !== "ready") throw new Error(`The status is ${opened.status}.`)
  return opened
}

async function sampleIds(database: Database): Promise<unknown[]> {
  return (await database.query("SELECT sample_id FROM sample ORDER BY sample_id")).map((row) => row.sample_id)
}

/**
 * The files of the test directory that this process has open. The operating system adds
 * ` (deleted)` to the path of a file that was replaced.
 */
function openFiles(): string[] {
  return readdirSync("/proc/self/fd")
    .map((descriptor) => {
      try {
        return readlinkSync(`/proc/self/fd/${descriptor}`)
      } catch {
        // The descriptor of the directory listing itself is closed already.
        return ""
      }
    })
    .filter((target) => target.startsWith(dir))
    .sort()
}

describe("databaseFile", () => {
  it("reports that the file is missing before the first load", async () => {
    expect(await file.open()).toEqual({ status: "missing" })
  })

  it("gives the config file and the rows of the loaded data entries", async () => {
    await load(["S1", "S2"])
    const { database, release } = ready(await file.open())
    try {
      expect(database.config).toEqual(exampleConfig())
      expect(await sampleIds(database)).toEqual(["S1", "S2"])
    } finally {
      release()
    }
  })

  it("passes the values of a query as parameters", async () => {
    await load(["S1", "S'2"])
    const { database, release } = ready(await file.open())
    try {
      expect(await database.query("SELECT sample_id FROM sample WHERE sample_id = $id", { id: "S'2" })).toEqual([{ sample_id: "S'2" }])
    } finally {
      release()
    }
  })

  it("reads the new data after a load, without a new call of databaseFile", async () => {
    await load(["S1"])
    const first = ready(await file.open())
    expect(await sampleIds(first.database)).toEqual(["S1"])
    first.release()

    await load(["S2", "S3"])
    const second = ready(await file.open())
    try {
      expect(await sampleIds(second.database)).toEqual(["S2", "S3"])
    } finally {
      second.release()
    }
  })

  it("lets a request that started before a load read the data from before, until the request calls release", async () => {
    await load(["S1"])
    const before = ready(await file.open())
    await load(["S2"])
    const after = ready(await file.open())
    try {
      expect(await sampleIds(before.database)).toEqual(["S1"])
      expect(await sampleIds(after.database)).toEqual(["S2"])
      expect(openFiles()).toEqual([databasePath, `${databasePath} (deleted)`])
    } finally {
      before.release()
      after.release()
    }
  })

  it("closes the file from before when the last request that reads the file calls release", async () => {
    await load(["S1"])
    const one = ready(await file.open())
    const two = ready(await file.open())
    await load(["S2"])
    const after = ready(await file.open())
    try {
      one.release()
      // A second call of release does not count as the release of the other request.
      one.release()
      expect(openFiles()).toEqual([databasePath, `${databasePath} (deleted)`])
      expect(await sampleIds(two.database)).toEqual(["S1"])
      two.release()
      expect(openFiles()).toEqual([databasePath])
    } finally {
      after.release()
    }
  })

  it("closes the file from before at the next call of open if no request reads the file", async () => {
    await load(["S1"])
    ready(await file.open()).release()
    expect(openFiles()).toEqual([databasePath])
    await load(["S2"])
    const after = ready(await file.open())
    try {
      expect(openFiles()).toEqual([databasePath])
    } finally {
      after.release()
    }
  })

  it("opens the file one time for requests that arrive at the same time", async () => {
    await load(["S1"])
    const opened = (await Promise.all([file.open(), file.open(), file.open()])).map(ready)
    try {
      expect(openFiles()).toEqual([databasePath])
      expect(await Promise.all(opened.map(({ database }) => sampleIds(database)))).toEqual([["S1"], ["S1"], ["S1"]])
    } finally {
      for (const { release } of opened) release()
    }
  })

  it("keeps the file open between two requests, so the second request does not open the file again", async () => {
    await load(["S1"])
    ready(await file.open()).release()
    rmSync(join(dir, "config.json"))
    // The file is at the path and did not change, so the second call reads the open file.
    const second = ready(await file.open())
    try {
      expect(await sampleIds(second.database)).toEqual(["S1"])
      expect(openFiles()).toEqual([databasePath])
    } finally {
      second.release()
    }
  })

  it("reports that the file is missing after the file is removed, and closes the file", async () => {
    await load(["S1"])
    ready(await file.open()).release()
    rmSync(databasePath)
    expect(await file.open()).toEqual({ status: "missing" })
    expect(openFiles()).toEqual([])
  })

  it("reports another format, and does not keep the file open", async () => {
    await load(["S1"])
    const writer = await DuckDBInstance.create(databasePath)
    const connection = await writer.connect()
    await connection.run("UPDATE load SET format = $format", { format: DATABASE_FORMAT + 1 })
    connection.closeSync()
    writer.closeSync()

    expect(await file.open()).toEqual({ status: "otherFormat", format: DATABASE_FORMAT + 1 })
    expect(await file.open()).toEqual({ status: "otherFormat", format: DATABASE_FORMAT + 1 })
    expect(openFiles()).toEqual([])
  })

  it("reads the file again after a load replaces a file of another format", async () => {
    await load(["S1"])
    const writer = await DuckDBInstance.create(databasePath)
    const connection = await writer.connect()
    await connection.run("UPDATE load SET format = 0")
    connection.closeSync()
    writer.closeSync()
    expect((await file.open()).status).toBe("otherFormat")

    await load(["S2"])
    const after = ready(await file.open())
    try {
      expect(await sampleIds(after.database)).toEqual(["S2"])
    } finally {
      after.release()
    }
  })

  it("rejects for a file that is not a database file, and reads the file again at the next call", async () => {
    writeFileSync(databasePath, "not a database file")
    await expect(file.open()).rejects.toThrow("not a valid DuckDB database file")
    expect(openFiles()).toEqual([])

    await load(["S1"])
    const after = ready(await file.open())
    try {
      expect(await sampleIds(after.database)).toEqual(["S1"])
    } finally {
      after.release()
    }
  })

  it("opens the file again after an open that failed, also if the file did not change", async () => {
    await load(["S1"])
    // While another process has the file open for writing, this process cannot open the file.
    const script = "import('@duckdb/node-api').then(async ({ DuckDBInstance }) => { await DuckDBInstance.create(process.argv[1]); console.log('open'); setInterval(() => undefined, 1000) })"
    const writer = spawn(process.execPath, ["-e", script, databasePath], { cwd: ROOT, stdio: ["ignore", "pipe", "inherit"] })
    try {
      await once(writer.stdout, "data")
      await expect(file.open()).rejects.toThrow("Could not set lock on file")
    } finally {
      writer.kill("SIGKILL")
      await once(writer, "exit")
    }

    const after = ready(await file.open())
    try {
      expect(await sampleIds(after.database)).toEqual(["S1"])
    } finally {
      after.release()
    }
  })

  it("closes the file when close is called and no request reads the file", async () => {
    await load(["S1"])
    const reader = ready(await file.open())
    file.close()
    expect(await sampleIds(reader.database)).toEqual(["S1"])
    reader.release()
    expect(openFiles()).toEqual([])
  })
})
