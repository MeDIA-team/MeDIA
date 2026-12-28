import { createReadStream } from "node:fs"
import { readFile } from "node:fs/promises"

import type { Config } from "./config"
import { checkConfig } from "./config.server"
import type { Entry } from "./entry"
import { checkEntryFile, type EntryFileSummary } from "./entry-file"

/** Writes one line of the output of a command. The caller adds the newline character. */
export type Write = (line: string) => void | Promise<void>

export interface ValidFiles {
  config: Config
  summary: EntryFileSummary
}

/** Receives each data entry that has no error, in the order of the entry file. */
export type AcceptEntry = (entry: Entry, line: number) => void | Promise<void>

/**
 * Checks a config file and an entry file, and writes one line for each error.
 *
 * Returns the config and the counts if the two files have no error, and `null` if a
 * file has an error. If the config file has an error, then the function does not check
 * the entry file, because the rules of the entry file need the config file.
 *
 * A caller that stores the data entries gives `start`. The function calls `start` one
 * time if the config file has no error, and gives each data entry without an error to
 * the function that `start` returns. Therefore, the caller stores the values that the
 * checks read, and the caller reads the entry file only one time.
 */
export async function validateFiles(
  configPath: string,
  entryPath: string,
  write: Write,
  start?: (config: Config) => AcceptEntry | Promise<AcceptEntry>,
): Promise<ValidFiles | null> {
  const config = await readConfig(configPath, write)
  if (config === null) {
    await write(`The command did not check ${entryPath}, because ${configPath} has an error.`)
    return null
  }

  const accept = await start?.(config)
  let summary: EntryFileSummary
  try {
    summary = await checkEntryFile(createReadStream(entryPath), config, (error) => write(`${entryPath}:${error.line}: ${error.reason}`), accept)
  } catch (error) {
    if (!isFileError(error)) throw error
    await write(`${entryPath}: ${unreadable(error)}`)
    return null
  }
  if (summary.errors > 0) {
    await write(`${counted(summary.errors, "error")} in ${entryPath}.`)
    return null
  }
  await write(`The two files have no error: ${counted(summary.lines, "data entry", "data entries")}, ${counted(summary.samples, "sample")}, ${counted(summary.patients, "patient")}.`)
  return { config, summary }
}

async function readConfig(path: string, write: Write): Promise<Config | null> {
  let bytes: Uint8Array
  try {
    bytes = await readFile(path)
  } catch (error) {
    await write(`${path}: ${unreadable(error)}`)
    return null
  }
  let value: unknown
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
  } catch (error) {
    await write(`${path}: The file is not valid ${error instanceof SyntaxError ? "JSON" : "UTF-8"}.`)
    return null
  }
  const errors = checkConfig(value)
  for (const reason of errors) await write(`${path}: ${reason}`)
  if (errors.length > 0) {
    await write(`${counted(errors.length, "error")} in ${path}.`)
    return null
  }
  return value as Config
}

/** Whether the error is from the file system, and not from the function that receives the entries. */
function isFileError(error: unknown): boolean {
  return error instanceof Error && "syscall" in error
}

function unreadable(error: unknown): string {
  const code = error instanceof Error && "code" in error ? String(error.code) : ""
  if (code === "ENOENT") return "The file does not exist."
  if (code === "EISDIR") return "The path is a directory."
  return `The command cannot read the file (${code === "" ? String(error) : code}).`
}

function counted(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}
