import { readdirSync, readlinkSync } from "node:fs"

import { DuckDBInstance } from "@duckdb/node-api"

export interface DatabaseContent {
  tables: string[]
  load: unknown[]
  sample: unknown[]
  patient: unknown[]
  meta: unknown[]
  metaField: unknown[]
}

/**
 * Every row of a database file, as JSON values: an integer of 64 bits is a string, and a
 * date is a string in the form `YYYY-MM-DD`. DuckDB orders text by the code points.
 */
export async function readDatabase(path: string): Promise<DatabaseContent> {
  const instance = await DuckDBInstance.create(path, { access_mode: "READ_ONLY" })
  const connection = await instance.connect()
  const rows = async (sql: string): Promise<unknown[]> => (await connection.runAndReadAll(sql)).getRowObjectsJson()
  try {
    return {
      tables: (await rows("SELECT table_name FROM duckdb_tables() ORDER BY table_name")).map((row) => String((row as { table_name: unknown }).table_name)),
      load: await rows("SELECT * FROM load"),
      sample: await rows("SELECT * FROM sample ORDER BY patient_id, sample_id"),
      patient: await rows("SELECT * FROM patient ORDER BY patient_id"),
      meta: await rows("SELECT * FROM meta ORDER BY data_type, key, patient_id, sample_id, value"),
      metaField: await rows("SELECT * FROM meta_field ORDER BY data_type, key"),
    }
  } finally {
    connection.closeSync()
    instance.closeSync()
  }
}

/**
 * The files in the directory that this process has open. The operating system adds
 * ` (deleted)` to the path of a file that was replaced.
 */
export function openFiles(dir: string): string[] {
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
