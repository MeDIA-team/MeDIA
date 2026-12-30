import { randomUUID } from "node:crypto"
import { existsSync, renameSync, rmSync, statSync } from "node:fs"
import { mkdir, open, writeFile } from "node:fs/promises"
import { join } from "node:path"

import type { Write } from "../data-files/validate.server"

import { ExportError, baseAddress, configDocument, documents } from "./search.server"

/** The names of the two files that the command writes into the output directory. */
export const CONFIG_FILE = "config.json"
export const ENTRY_FILE = "data.jsonl"

/** The number of data entries that the command reads with one request, and keeps in memory. */
const PAGE_SIZE = 1000

export interface ExportOptions {
  /** Whether the command replaces a `config.json` and a `data.jsonl` that are in the output directory. */
  force: boolean
  pageSize?: number
}

/**
 * Writes a config file and an entry file from the `config` index and the `data` index of
 * an Elasticsearch.
 *
 * The function writes the two files under temporary names, and renames the two files
 * after the function wrote every data entry. Therefore, a failure leaves no `config.json`
 * and no `data.jsonl` that lacks data entries.
 *
 * The function does not check the two files against the rules of the config file and of
 * the entry file. The load command checks the two files.
 *
 * Returns `true` if the function wrote the two files. Returns `false` and writes the
 * reason if the export failed. Rejects for a failure that is not a failure of the export.
 */
export async function exportIndices(url: string, directory: string, options: ExportOptions, write: Write): Promise<boolean> {
  const configPath = join(directory, CONFIG_FILE)
  const entryPath = join(directory, ENTRY_FILE)
  const suffix = `.${randomUUID()}.tmp`
  const newConfigPath = `${configPath}${suffix}`
  const newEntryPath = `${entryPath}${suffix}`
  /** The files with temporary names that the function can have created. */
  const temporary: string[] = []

  /** Stops the export if the command must not replace a file of the output directory. */
  function checkOutput(): void {
    if (existsSync(directory) && !statSync(directory).isDirectory()) throw new ExportError(`${directory} is not a directory.`)
    if (options.force) return
    const present = [configPath, entryPath].filter((path) => existsSync(path))
    if (present.length > 0) {
      throw new ExportError(`${present.join(" and ")} ${present.length === 1 ? "exists" : "exist"}. To replace ${CONFIG_FILE} and ${ENTRY_FILE}, add --force.`)
    }
  }

  try {
    const base = baseAddress(url)
    checkOutput()
    const config = withoutForm(await configDocument(base))

    const entries = await writing(directory, async () => {
      await mkdir(directory, { recursive: true })
      temporary.push(newConfigPath, newEntryPath)
      await writeFile(newConfigPath, `${JSON.stringify(config, null, 2)}\n`, { flag: "wx" })
      return await open(newEntryPath, "wx")
    })
    let total = 0
    let written = 0
    try {
      for await (const page of documents(base, "data", options.pageSize ?? PAGE_SIZE)) {
        total = page.total
        // `JSON.stringify` writes a newline character in a value as `\n`, so each data entry is one line.
        const lines = page.sources.map((source) => `${JSON.stringify(source)}\n`).join("")
        await writing(newEntryPath, () => entries.writeFile(lines))
        written += page.sources.length
      }
    } finally {
      await entries.close()
    }
    if (written !== total) {
      throw new ExportError(`Elasticsearch reported ${counted(total, "document")} in the data index, but the command read ${counted(written, "document")}.`)
    }

    // The export can run for a long time, so a file can appear in the output directory after the first check.
    checkOutput()
    await writing(directory, () => {
      renameSync(newEntryPath, entryPath)
      renameSync(newConfigPath, configPath)
    })
    await write(`Wrote ${configPath}.`)
    await write(`Wrote ${entryPath}: ${counted(written, "data entry", "data entries")}.`)
    return true
  } catch (error) {
    if (!(error instanceof ExportError)) throw error
    await write(error.message)
    return false
  } finally {
    for (const path of temporary) rmSync(path, { force: true })
  }
}

/**
 * The config file of the document of the `config` index. In the `config` index, each
 * field has the key `form`, and the config file has no `form`.
 *
 * The function changes nothing else, also if the document does not have the form of a config.
 */
function withoutForm(document: Record<string, unknown>): Record<string, unknown> {
  const filter = document.filter
  if (!isRecord(filter) || !Array.isArray(filter.fields)) return document
  const fields = filter.fields.map((field: unknown) => {
    if (!isRecord(field)) return field
    const { form: _form, ...rest } = field
    return rest
  })
  return { ...document, filter: { ...filter, fields } }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** Runs a step that writes to the file system, and reports a failure of the file system as a failure of the export. */
async function writing<T>(path: string, step: () => T | Promise<T>): Promise<T> {
  try {
    return await step()
  } catch (error) {
    if (!(error instanceof Error) || !("syscall" in error) || !("code" in error)) throw error
    const place = "path" in error && typeof error.path === "string" ? error.path : path
    throw new ExportError(`The command cannot write ${place} (${String(error.code)}).`)
  }
}

function counted(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}
