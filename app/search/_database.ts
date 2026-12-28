import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type { Config } from "../data-files/config"
import { loadFiles } from "../database/load.server"
import { databaseFile, type Database } from "../database/open.server"

export interface TestDatabase {
  database: Database
  /** Closes the database file, and removes the temporary directory. */
  close: () => void
}

/** Loads the data entries into a database file in a temporary directory of its own, and opens the database file. */
export async function openTestDatabase(config: Config, entries: readonly Record<string, unknown>[]): Promise<TestDatabase> {
  const dir = mkdtempSync(join(tmpdir(), "media-search-"))
  const file = databaseFile(join(dir, "media.duckdb"))
  const remove = (): void => {
    file.close()
    rmSync(dir, { recursive: true, force: true })
  }
  try {
    writeFileSync(join(dir, "config.json"), JSON.stringify(config))
    writeFileSync(join(dir, "data.jsonl"), entries.map((entry) => JSON.stringify(entry) + "\n").join(""))
    const lines: string[] = []
    const loaded = await loadFiles(join(dir, "config.json"), join(dir, "data.jsonl"), join(dir, "media.duckdb"), (line) => {
      lines.push(line)
    })
    if (!loaded) throw new Error(`The load failed:\n${lines.join("\n")}`)
    const opened = await file.open()
    if (opened.status !== "ready") throw new Error(`The status of the database file is ${opened.status}.`)
    return {
      database: opened.database,
      close: () => {
        opened.release()
        remove()
      },
    }
  } catch (error) {
    remove()
    throw error
  }
}

/** Gives a database with the data entries to the function, and closes the database after the function. */
export async function withDatabase<T>(config: Config, entries: readonly Record<string, unknown>[], run: (database: Database) => Promise<T>): Promise<T> {
  const { database, close } = await openTestDatabase(config, entries)
  try {
    return await run(database)
  } finally {
    close()
  }
}
