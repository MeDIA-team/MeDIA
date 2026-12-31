import { spawn } from "node:child_process"
import { once } from "node:events"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { DuckDBInstance } from "@duckdb/node-api"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { exampleConfig } from "../data-files/_config"

import { openFiles as openFilesIn } from "./_database"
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

/** The files of the test directory that this process has open. */
function openFiles(): string[] {
  return openFilesIn(dir)
}

/** The sample ids `S0000`, `S0001`, and so on. A result with 5000 rows has more than one part. */
function manySampleIds(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `S${String(index).padStart(4, "0")}`)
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

  it("opens the file for reading only, so a query cannot change the data", async () => {
    await load(["S1"])
    const { database, release } = ready(await file.open())
    try {
      for (const sql of ["CREATE TABLE other (id VARCHAR)", "DELETE FROM sample"]) {
        await expect(database.query(sql)).rejects.toThrow("read-only mode")
      }
      expect(await sampleIds(database)).toEqual(["S1"])
    } finally {
      release()
    }
  })

  it("limits the memory of DuckDB to 40% of the memory of the container", async () => {
    await load(["S1"])
    // A container with 1 GiB.
    const memory = vi.spyOn(process, "constrainedMemory").mockReturnValue(2 ** 30)
    const setting = "SELECT current_setting('memory_limit') AS memory"
    const limited = await DuckDBInstance.create(":memory:", { memory_limit: "409MiB" })
    const connection = await limited.connect()
    const { database, release } = ready(await file.open())
    try {
      // DuckDB rounds the limit in the text of the setting, so another instance gives the expected text.
      expect(await database.query(setting)).toEqual((await connection.runAndReadAll(setting)).getRowObjectsJson())
    } finally {
      release()
      connection.closeSync()
      limited.closeSync()
      memory.mockRestore()
    }
  })
})

describe("the stream of a database", () => {
  it("returns the rows of a query in more than one part, in the order of the query", async () => {
    const ids = manySampleIds(5000)
    await load(ids)
    const { database, release } = ready(await file.open())
    try {
      const parts: string[][] = []
      for await (const rows of database.stream("SELECT sample_id FROM sample ORDER BY sample_id DESC")) {
        parts.push(rows.map((row) => row.sample_id as string))
      }
      expect(parts.length).toBeGreaterThan(1)
      expect(parts.every((part) => part.length > 0)).toBe(true)
      expect(parts.flat()).toEqual(ids.toReversed())
    } finally {
      release()
    }
  })

  it("returns no part for a query without a row", async () => {
    await load(["S1"])
    const { database, release } = ready(await file.open())
    try {
      const parts: unknown[] = []
      for await (const rows of database.stream("SELECT sample_id FROM sample WHERE sample_id = $id", { id: "S2" })) parts.push(rows)
      expect(parts).toEqual([])
    } finally {
      release()
    }
  })

  it("passes the values of a query as parameters", async () => {
    await load(["S1", "S'2"])
    const { database, release } = ready(await file.open())
    try {
      const parts: unknown[] = []
      for await (const rows of database.stream("SELECT sample_id FROM sample WHERE sample_id = $id", { id: "S'2" })) parts.push(rows)
      expect(parts).toEqual([[{ sample_id: "S'2" }]])
    } finally {
      release()
    }
  })

  it("runs other queries and other streams while a result is not read to the end", async () => {
    const ids = manySampleIds(5000)
    await load(ids)
    const { database, release } = ready(await file.open())
    const first = database.stream("SELECT sample_id FROM sample ORDER BY sample_id")
    const second = database.stream("SELECT sample_id FROM sample ORDER BY sample_id DESC")
    try {
      const firstPart = await first.next()
      const secondPart = await second.next()
      expect(firstPart.value?.[0]).toEqual({ sample_id: "S0000" })
      expect(secondPart.value?.[0]).toEqual({ sample_id: "S4999" })
      expect(await database.query("SELECT count(*) AS samples FROM sample")).toEqual([{ samples: "5000" }])
      // Each stream continues at its own place.
      const rest: string[] = []
      for await (const rows of first) rest.push(...rows.map((row) => row.sample_id as string))
      expect([...(firstPart.value ?? []).map((row) => row.sample_id), ...rest]).toEqual(ids)
    } finally {
      await first.return()
      await second.return()
      release()
    }
  })

  it("returns the rows from before to the end if a load replaces the file while the caller reads the result", async () => {
    const ids = manySampleIds(5000)
    await load(ids)
    const before = ready(await file.open())
    const read: string[] = []
    try {
      const stream = before.database.stream("SELECT sample_id FROM sample ORDER BY sample_id")
      const firstPart = await stream.next()
      read.push(...(firstPart.value ?? []).map((row) => row.sample_id as string))
      await load(["S1"])
      ready(await file.open()).release()
      for await (const rows of stream) read.push(...rows.map((row) => row.sample_id as string))
    } finally {
      before.release()
    }
    expect(read).toEqual(ids)
    expect(openFiles()).toEqual([databasePath])
  })

  it("closes the result if the caller stops before the last part, so the file from before closes", async () => {
    await load(manySampleIds(5000))
    const { database, release } = ready(await file.open())
    // After this call, the file closes when the request calls release.
    file.close()
    const stream = database.stream("SELECT sample_id FROM sample ORDER BY sample_id")
    expect((await stream.next()).done).toBe(false)
    await stream.return()
    release()
    expect(openFiles()).toEqual([])
  })

  it("closes the result after the last part", async () => {
    await load(manySampleIds(5000))
    const { database, release } = ready(await file.open())
    file.close()
    let rows = 0
    for await (const part of database.stream("SELECT sample_id FROM sample")) rows += part.length
    expect(rows).toBe(5000)
    release()
    expect(openFiles()).toEqual([])
  })

  it("rejects at the first part for a query that DuckDB does not accept, and closes the connection", async () => {
    await load(["S1"])
    const { database, release } = ready(await file.open())
    file.close()
    await expect(database.stream("SELECT nothing FROM sample").next()).rejects.toThrow("nothing")
    expect(await sampleIds(database)).toEqual(["S1"])
    release()
    expect(openFiles()).toEqual([])
  })
})

describe("the lists of ids of a query", () => {
  const PICKED = "SELECT sample_id FROM sample WHERE sample_id IN (SELECT id FROM temp.picked) ORDER BY sample_id"

  it("gives each list to the query as a temporary table with the column id", async () => {
    await load(["S1", "S2", "S'3", "S4"])
    const { database, release } = ready(await file.open())
    try {
      // The list has an id two times, and an id that no sample has.
      expect(await database.query(PICKED, undefined, undefined, { picked: ["S2", "S'3", "S2", "S9"] })).toEqual([{ sample_id: "S'3" }, { sample_id: "S2" }])
      expect(await database.query(PICKED, undefined, undefined, { picked: [] })).toEqual([])
      expect(await database.query(
        "SELECT sample_id FROM sample WHERE sample_id IN (SELECT id FROM temp.first) AND sample_id NOT IN (SELECT id FROM temp.second2) AND sample_id <> $id ORDER BY sample_id",
        { id: "S4" },
        undefined,
        { first: ["S1", "S2", "S4"], second2: ["S2"] },
      )).toEqual([{ sample_id: "S1" }])
    } finally {
      release()
    }
  })

  it("gives a list with more ids than one part of a result to a stream", async () => {
    const ids = manySampleIds(5000)
    await load(ids)
    const { database, release } = ready(await file.open())
    try {
      const picked = ids.filter((_, index) => index % 2 === 0)
      const read: unknown[] = []
      for await (const rows of database.stream(PICKED, undefined, undefined, { picked })) read.push(...rows.map((row) => row.sample_id))
      expect(read).toEqual(picked)
    } finally {
      release()
    }
  })

  it("does not show the list of one query to another query", async () => {
    await load(["S1", "S2"])
    const { database, release } = ready(await file.open())
    try {
      const stream = database.stream(PICKED, undefined, undefined, { picked: ["S1"] })
      expect((await stream.next()).value).toEqual([{ sample_id: "S1" }])
      // The other queries run while the connection of the stream has the table, and after the connection is closed.
      await expect(database.query(PICKED)).rejects.toThrow("picked")
      expect(await database.query(PICKED, undefined, undefined, { picked: ["S2"] })).toEqual([{ sample_id: "S2" }])
      await stream.return()
      await expect(database.query(PICKED)).rejects.toThrow("picked")
    } finally {
      release()
    }
  })

  it.each(["", "Picked", "1st", "a b", "x; DROP TABLE sample", "temp.x", "x\"y"])("rejects the name %j of a list, because the name is a part of the text of a query", async (name) => {
    await load(["S1"])
    const { database, release } = ready(await file.open())
    try {
      await expect(database.query("SELECT 1", undefined, undefined, { [name]: ["S1"] })).rejects.toThrow("is not a name of a list of ids")
      await expect(database.stream("SELECT 1", undefined, undefined, { [name]: ["S1"] }).next()).rejects.toThrow("is not a name of a list of ids")
      expect(await sampleIds(database)).toEqual(["S1"])
    } finally {
      release()
    }
  })
})
