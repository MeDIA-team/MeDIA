import { randomUUID } from "node:crypto"
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, renameSync, rmSync } from "node:fs"
import { hostname } from "node:os"
import { basename, dirname, join } from "node:path"

import { DuckDBInstance } from "@duckdb/node-api"

import type { Config } from "../data-files/config"
import type { Entry } from "../data-files/entry"
import { validateFiles, type Write } from "../data-files/validate.server"

import { DATABASE_FORMAT, fieldColumns } from "./schema"
import { machineLoadDuckdbOptions } from "./settings.server"

/**
 * Replaces all data of the app with the content of a config file and an entry file.
 *
 * The function writes a new database file next to the current database file, and then
 * renames the new file to the name of the current file. A rename is one step for every
 * other process. Therefore, a process that reads the database file sees all rows of the
 * file before or all rows of the new file, and a failure leaves the current file as the
 * file is.
 *
 * The function does not write into the current database file, because a process that
 * has the file open for reading holds a lock, and a writer cannot open the file.
 *
 * Returns `true` if the function replaced the database file. Returns `false` if a file
 * has an error, or if a load that started later and has no error in its two files stopped
 * this load. Rejects for another failure.
 */
export async function loadFiles(configPath: string, entryPath: string, databasePath: string, write: Write): Promise<boolean> {
  const directory = dirname(databasePath)
  mkdirSync(directory, { recursive: true })
  // A load that the operating system stopped could not remove its files. The files use the
  // disk that this load needs, so the files are removed before this load writes data.
  removeNewFiles(directory, basename(databasePath), isOfEndedProcess)
  const started = Date.now()
  const newPath = join(directory, `${basename(databasePath)}.${started}-${process.pid}-${HOST}-${randomUUID()}.tmp`)

  const opened: { staging?: Staging } = {}
  try {
    const valid = await validateFiles(configPath, entryPath, write, async (config) => {
      opened.staging = await openStaging(newPath, config)
      return opened.staging.append
    })
    if (valid === null || opened.staging === undefined) {
      await write(`The command did not change ${databasePath}.`)
      return false
    }
    // The files are removed only after the check of the two files, so a load with an
    // error does not stop another load. Of the loads without an error, the load that
    // starts last decides the data. The call also removes the files that a load on another
    // host left. A file without a time is a file of a load that started before.
    removeNewFiles(directory, basename(databasePath), (load) => Number(/^\d+(?=-)/.exec(load)?.[0] ?? 0) < started)
    try {
      await opened.staging.finish()
      renameSync(newPath, databasePath)
    } catch (error) {
      if (existsSync(newPath)) throw error
      await write(`The load stopped, because another data:load command started. This command did not change ${databasePath}.`)
      return false
    }
    // The rename is in the directory, so the directory goes to the disk too.
    const handle = openSync(directory, "r")
    try {
      fsyncSync(handle)
    } finally {
      closeSync(handle)
    }
    await write(`Loaded the two files into ${databasePath}.`)
    return true
  } finally {
    opened.staging?.close()
    for (const path of filesOf(newPath)) rmSync(path, { recursive: true, force: true })
  }
}

/** The new database file of a load, the write-ahead log of the file, and the directory for the data that does not fit in memory. */
function filesOf(newPath: string): string[] {
  return [newPath, `${newPath}.wal`, `${newPath}.tmp`]
}

/** The name of the host, which is the container, as a part of the name of a file. */
const HOST = hostname().replaceAll(/[^A-Za-z0-9]/g, "_")

/**
 * Whether the process of a load ended. The name of a new database file has the time at
 * which the load started, the id of the process, and the host. The process of a load on
 * another host can run, because only the other host knows the id of the process.
 *
 * @param load The part of the name of the file for the load.
 */
function isOfEndedProcess(load: string): boolean {
  const [, pid, host] = /^\d+-(\d+)-(\w+)-/.exec(load) ?? []
  if (pid === undefined || host !== HOST) return false
  try {
    // The signal 0 only checks whether the process exists.
    process.kill(Number(pid), 0)
    return false
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ESRCH"
  }
}

/** Removes the files of the loads for which `isOld` returns `true`. The argument of `isOld` is the part of the name of the file for the load. */
function removeNewFiles(directory: string, name: string, isOld: (load: string) => boolean): void {
  const prefix = `${name}.`
  for (const file of readdirSync(directory)) {
    if (!file.startsWith(prefix)) continue
    const [, load] = /^([^.]+)\.tmp(?:\.wal|\.tmp)?$/.exec(file.slice(prefix.length)) ?? []
    if (load !== undefined && isOld(load)) rmSync(join(directory, file), { recursive: true, force: true })
  }
}

interface Staging {
  /** Stores one data entry that has no error. */
  append: (entry: Entry) => void
  /** Creates the tables from the stored data entries, and closes the database file. */
  finish: () => Promise<void>
  /** Closes the database file. A second call does nothing. */
  close: () => void
}

/**
 * Opens a new database file, and keeps the data entries in two temporary tables until
 * `finish` creates the tables of the app. A temporary table is not in the database file.
 */
async function openStaging(path: string, config: Config): Promise<Staging> {
  const columns = fieldColumns(config)
  const fieldIds = new Set(config.filter.fields.map((field) => field.id))
  const instance = await DuckDBInstance.create(path, machineLoadDuckdbOptions())
  const connection = await instance.connect()
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    connection.closeSync()
    instance.closeSync()
  }

  try {
    // A date is text here, and `finish` casts the text. The check of the entry file
    // accepted the text as a date.
    await connection.run(`
      CREATE TEMP TABLE entry (
        patient_id VARCHAR, sample_id VARCHAR, data_type VARCHAR
        ${columns.map(({ column, sqlType }) => `, ${column} ${sqlType === "DATE" ? "VARCHAR" : sqlType}`).join("")}
      )`)
    await connection.run("CREATE TEMP TABLE meta (patient_id VARCHAR, sample_id VARCHAR, data_type VARCHAR, key VARCHAR, value VARCHAR)")
    const entries = await connection.createAppender("entry", null, "temp")
    const metaFields = await connection.createAppender("meta", null, "temp")

    const append = (entry: Entry): void => {
      const patientId = entry.patientId as string
      const sampleId = entry.sampleId as string
      const dataType = entry.dataType as string
      entries.appendVarchar(patientId)
      entries.appendVarchar(sampleId)
      entries.appendVarchar(dataType)
      for (const { field } of columns) {
        // The id of a field can be the name of a property that every object has.
        const value: unknown = Object.hasOwn(entry, field.id) ? entry[field.id] : undefined
        if (value === undefined || value === null) entries.appendNull()
        else if (field.type === "integer") entries.appendBigInt(BigInt(value as number))
        else entries.appendVarchar(value as string)
      }
      entries.endRow()
      for (const [key, value] of Object.entries(entry)) {
        // The check of the entry file accepted a string, a number, a boolean, or null.
        if (fieldIds.has(key) || (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean")) continue
        metaFields.appendVarchar(patientId)
        metaFields.appendVarchar(sampleId)
        metaFields.appendVarchar(dataType)
        metaFields.appendVarchar(key)
        metaFields.appendVarchar(String(value))
        metaFields.endRow()
      }
    }

    const finish = async (): Promise<void> => {
      entries.closeSync()
      metaFields.closeSync()
      // The different values of each field, in ascending order. A row without a value has an empty list.
      const lists = columns.map(({ column, sqlType }) => {
        const value = sqlType === "DATE" ? `CAST(${column} AS DATE)` : column
        return `coalesce(list_sort(list(DISTINCT ${value}) FILTER (${column} IS NOT NULL)), CAST([] AS ${sqlType}[])) AS ${column},`
      }).join("\n          ")
      await connection.run(`
        CREATE TABLE sample AS
        SELECT
          any_value(patient_id) AS patient_id,
          sample_id,
          ${lists}
          list_sort(list(DISTINCT data_type)) AS data_types
        FROM temp.entry
        GROUP BY sample_id
        ORDER BY patient_id, sample_id`)
      await connection.run(`
        CREATE TABLE patient AS
        SELECT
          patient_id,
          list_sort(list(DISTINCT sample_id)) AS sample_ids,
          ${lists}
          list_sort(list(DISTINCT data_type)) AS data_types,
          count(DISTINCT sample_id) AS samples
        FROM temp.entry
        GROUP BY patient_id
        ORDER BY patient_id`)
      // The order puts the rows of one meta field of one data type next to each other,
      // so a query for one column reads a small part of the table.
      await connection.run(`
        CREATE TABLE meta AS
        SELECT DISTINCT patient_id, sample_id, data_type, key, value
        FROM temp.meta
        ORDER BY data_type, key, patient_id, sample_id, value`)
      await connection.run("CREATE TABLE meta_field AS SELECT DISTINCT data_type, key FROM meta ORDER BY data_type, key")
      await connection.run("CREATE TABLE load (format INTEGER, config VARCHAR)")
      await connection.run("INSERT INTO load VALUES ($format, $config)", { format: DATABASE_FORMAT, config: JSON.stringify(config) })
      await connection.run("CHECKPOINT")
      close()
    }

    return { append, finish, close }
  } catch (error) {
    close()
    throw error
  }
}
