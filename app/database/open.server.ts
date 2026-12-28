import { statSync } from "node:fs"

import { DuckDBInstance, type DuckDBConnection, type DuckDBType, type DuckDBValue, type Json } from "@duckdb/node-api"

import type { Config } from "../data-files/config"

import { DATABASE_FORMAT } from "./schema"
import { machineDuckdbOptions } from "./settings.server"

/** One row of a result. An integer of 64 bits is a string, and a date is a string in the form `YYYY-MM-DD`. */
export type Row = Record<string, Json>

/**
 * The lists of ids of one query, by the name of the list. The query reads the list
 * `<name>` as the column `id` of the temporary table `temp.<name>`.
 *
 * A list with many ids is not a value of the query. As a value, a list needs several
 * hundred bytes of memory for each id, and the memory limit of DuckDB does not count
 * this memory. With the ids of every sample of a large data set, the operating system
 * ends the web server in a container with a small memory limit.
 */
export type IdLists = Record<string, readonly string[]>

/** The content of the database file at the time of one request. */
export interface Database {
  /** The config file that the load command stored together with the data entries. */
  config: Config
  /**
   * Runs one query, and returns all rows.
   *
   * Each call uses a connection of its own. Two queries on one connection run one after
   * the other, and two queries on two connections run at the same time.
   */
  query: (sql: string, values?: Record<string, DuckDBValue>, types?: Record<string, DuckDBType>, ids?: IdLists) => Promise<Row[]>
  /**
   * Runs one query, and returns the rows in parts, in the order of the query.
   *
   * The call reads the next part only when the caller asks for the next part. Therefore,
   * a result with many rows never has to fit in the memory of the web server.
   *
   * Each call uses a connection of its own, because a connection cannot start another
   * query while a result of the connection is not read to the end. The connection closes
   * when the caller reads the last part, and when the caller stops before the last part.
   */
  stream: (sql: string, values?: Record<string, DuckDBValue>, types?: Record<string, DuckDBType>, ids?: IdLists) => AsyncGenerator<Row[], void, void>
}

/**
 * What a request finds at the path of the database file.
 *
 * - `ready`: The request can read the data. The request calls `release` after its last query,
 *   and after the end of every result that the request reads in parts.
 * - `missing`: The file does not exist, because no load command finished.
 * - `otherFormat`: The tables of the file have another version than the version that this
 *   code reads. A load command of another version of the app wrote the file.
 */
export type Opened =
  | { status: "ready", database: Database, release: () => void }
  | { status: "missing" }
  | { status: "otherFormat", format: number }

export interface DatabaseFile {
  /** Opens the content that the file has now. */
  open: () => Promise<Opened>
  /** Closes the file after the last request that reads the file calls `release`. */
  close: () => void
}

interface Content {
  /** `null` after the instance is closed. */
  instance: DuckDBInstance | null
  format: number
  config: Config | null
  /** The number of requests that read the content and did not call `release`. */
  readers: number
  /** Whether the file at the path has other content now. */
  replaced: boolean
}

/**
 * Reads a database file that the load command replaces while the web server runs.
 *
 * `open` compares the file at the path with the file that is open. If the load command
 * replaced the file, then `open` opens the new file. Therefore, the web server reads the
 * new data without a restart. A request that started before reads the data from before
 * until the request calls `release`, so one request never reads a mix of the two files.
 *
 * DuckDB keeps a file open until the instance is closed, and a file that was replaced
 * uses the disk until then. Therefore, the content from before is closed when its last
 * request calls `release`.
 */
export function databaseFile(path: string): DatabaseFile {
  let current: { identity: string, content: Promise<Content> } | null = null

  const retire = (): void => {
    const old = current
    current = null
    if (old === null) return
    old.content.then((content) => {
      content.replaced = true
      closeIfUnused(content)
    }, () => undefined)
  }

  const open = async (): Promise<Opened> => {
    const identity = identityOf(path)
    if (identity === null) {
      retire()
      return { status: "missing" }
    }
    if (current?.identity !== identity) {
      retire()
      current = { identity, content: read(path) }
    }
    const mine = current
    let content: Content
    try {
      content = await mine.content
    } catch (error) {
      // The next call reads the file again.
      if (current === mine) current = null
      throw error
    }
    if (content.config === null) return { status: "otherFormat", format: content.format }
    const { instance, config } = content
    // Another call replaced and closed the content while this call waited.
    if (instance === null) return open()

    content.readers += 1
    let released = false
    return {
      status: "ready",
      database: {
        config,
        query: (sql, values, types, ids) => query(instance, sql, values, types, ids),
        stream: (sql, values, types, ids) => stream(instance, sql, values, types, ids),
      },
      release: () => {
        if (released) return
        released = true
        content.readers -= 1
        closeIfUnused(content)
      },
    }
  }

  return { open, close: retire }
}

/**
 * A text that changes if the file at the path changes, or `null` if no file is at the path.
 *
 * The load command writes a new file and renames the new file to the path. Therefore, the
 * number of the inode changes with every load.
 */
function identityOf(path: string): string | null {
  const stat = statSync(path, { bigint: true, throwIfNoEntry: false })
  return stat === undefined ? null : `${stat.ino}:${stat.mtimeNs}:${stat.size}`
}

async function read(path: string): Promise<Content> {
  // The web server only reads. A process that has the file open for reading does not
  // stop the load command, because the load command never opens this file for writing.
  const instance = await DuckDBInstance.create(path, { ...machineDuckdbOptions(), access_mode: "READ_ONLY" })
  try {
    const [load] = await query(instance, "SELECT format, config FROM load")
    const format = Number(load?.format)
    if (format !== DATABASE_FORMAT) {
      instance.closeSync()
      return { instance: null, format, config: null, readers: 0, replaced: false }
    }
    return { instance, format, config: JSON.parse(load?.config as string) as Config, readers: 0, replaced: false }
  } catch (error) {
    instance.closeSync()
    throw error
  }
}

function closeIfUnused(content: Content): void {
  if (!content.replaced || content.readers > 0 || content.instance === null) return
  content.instance.closeSync()
  content.instance = null
}

/**
 * Creates the temporary table of each list of ids. A temporary table belongs to one
 * connection, and DuckDB removes the table when the connection closes.
 */
async function createIdTables(connection: DuckDBConnection, lists: IdLists = {}): Promise<void> {
  for (const [name, ids] of Object.entries(lists)) {
    // The name is a part of the text of a query.
    if (!/^[a-z][a-z0-9_]*$/.test(name)) throw new Error(`${JSON.stringify(name)} is not a name of a list of ids.`)
    await connection.run(`CREATE TEMP TABLE ${name} (id VARCHAR)`)
    const appender = await connection.createAppender(name, null, "temp")
    try {
      for (const id of ids) {
        appender.appendVarchar(id)
        appender.endRow()
      }
    } finally {
      appender.closeSync()
    }
  }
}

async function query(instance: DuckDBInstance, sql: string, values?: Record<string, DuckDBValue>, types?: Record<string, DuckDBType>, ids?: IdLists): Promise<Row[]> {
  const connection = await instance.connect()
  try {
    await createIdTables(connection, ids)
    return (await connection.runAndReadAll(sql, values, types)).getRowObjectsJson()
  } finally {
    connection.closeSync()
  }
}

async function* stream(instance: DuckDBInstance, sql: string, values?: Record<string, DuckDBValue>, types?: Record<string, DuckDBType>, ids?: IdLists): AsyncGenerator<Row[], void, void> {
  const connection = await instance.connect()
  try {
    await createIdTables(connection, ids)
    const result = await connection.stream(sql, values, types)
    try {
      yield* result.yieldRowObjectJson()
    } finally {
      // A result that is not read to the end keeps the database file open, also after the connection is closed.
      result.closeSync()
    }
  } finally {
    connection.closeSync()
  }
}
