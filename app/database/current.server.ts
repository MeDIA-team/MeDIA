import { databaseFile, type DatabaseFile } from "./open.server"
import { DATABASE_FILE } from "./schema"

const holder = globalThis as typeof globalThis & { mediaDatabaseFile?: DatabaseFile }

/**
 * The database file that the web server reads.
 *
 * The process has one `DatabaseFile`, so that every request reads the same open file.
 * The dev server loads a changed module again, and a variable of this module would then
 * open the file one more time. Therefore, the `DatabaseFile` is a property of `globalThis`.
 */
export function serverDatabaseFile(): DatabaseFile {
  holder.mediaDatabaseFile ??= databaseFile(DATABASE_FILE)
  return holder.mediaDatabaseFile
}
