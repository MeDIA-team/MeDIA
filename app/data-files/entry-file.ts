import type { Config } from "./config"
import { checkEntry, entryRules, type Entry } from "./entry"

export interface EntryFileError {
  /** The number of the line in the entry file. The first line is 1. */
  line: number
  reason: string
}

export interface EntryFileSummary {
  lines: number
  errors: number
  /** The number of different `sampleId` values. */
  samples: number
  /** The number of different `patientId` values. */
  patients: number
}

/**
 * Splits the bytes of a file into lines at the newline character.
 *
 * The function splits bytes and not text, so that a line that is not valid UTF-8 does
 * not change the other lines. In UTF-8, the byte of the newline character is never a
 * part of another character.
 */
export async function* lines(chunks: AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array> {
  // The start of the current line, from the chunks before the current chunk.
  let rest: Uint8Array[] = []
  for await (const chunk of chunks) {
    let from = 0
    for (;;) {
      const at = chunk.indexOf(0x0a, from)
      if (at < 0) break
      yield joined(rest, chunk.subarray(from, at))
      rest = []
      from = at + 1
    }
    // A copy, because the source of the chunks can use the memory of a chunk again.
    if (from < chunk.length) rest.push(chunk.slice(from))
  }
  if (rest.length > 0) yield joined(rest, new Uint8Array())
}

function joined(parts: readonly Uint8Array[], last: Uint8Array): Uint8Array {
  if (parts.length === 0) return last
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, last.length))
  let at = 0
  for (const part of [...parts, last]) {
    whole.set(part, at)
    at += part.length
  }
  return whole
}

/**
 * Checks every line of an entry file against the config file and the rules of the entry
 * file, and reports each error when the function finds the error. The function gives
 * each line without an error to `accept`.
 *
 * The function keeps one item for each sample and one item for each patient, and does
 * not keep the lines. Therefore, the memory that the function uses does not depend on
 * the size of the file.
 */
export async function checkEntryFile(
  chunks: AsyncIterable<Uint8Array>,
  config: Config,
  report: (error: EntryFileError) => void | Promise<void>,
  accept?: (entry: Entry, line: number) => void | Promise<void>,
): Promise<EntryFileSummary> {
  const rules = entryRules(config)
  // Without `fatal`, the decoder replaces a wrong byte with U+FFFD, and the app shows the
  // replaced text. With `ignoreBOM`, the decoder keeps a byte order mark in the text.
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
  const firstLineOfSample = new Map<string, { patientId: string, line: number }>()
  const patients = new Set<string>()

  /** The errors of one line, and the entry if the line is a JSON object. */
  function checked(bytes: Uint8Array, line: number): { reasons: string[], entry?: Entry } {
    let text: string
    try {
      text = decoder.decode(bytes)
    } catch {
      return { reasons: ["The line is not valid UTF-8."] }
    }
    if (line === 1 && text.startsWith("\uFEFF")) return { reasons: ["The file starts with a byte order mark (BOM). Remove the byte order mark."] }
    if (text.trim() === "") return { reasons: ["The line is empty."] }
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch {
      return { reasons: ["The line is not valid JSON."] }
    }
    const reasons = checkEntry(value, rules)
    if (typeof value !== "object" || value === null || Array.isArray(value)) return { reasons }
    const entry = value as Entry
    const { patientId, sampleId } = entry
    if (typeof patientId !== "string" || patientId === "" || typeof sampleId !== "string" || sampleId === "") return { reasons, entry }
    patients.add(patientId)
    const first = firstLineOfSample.get(sampleId)
    if (first === undefined) {
      firstLineOfSample.set(sampleId, { patientId, line })
    } else if (first.patientId !== patientId) {
      reasons.push(`The sample "${sampleId}" has the patientId "${patientId}", but line ${first.line} has the patientId "${first.patientId}" for the same sample.`)
    }
    return { reasons, entry }
  }

  let line = 0
  let errors = 0
  for await (const bytes of lines(chunks)) {
    line += 1
    const { reasons, entry } = checked(bytes, line)
    for (const reason of reasons) {
      errors += 1
      await report({ line, reason })
    }
    if (reasons.length === 0 && entry !== undefined) await accept?.(entry, line)
  }
  return { lines: line, errors, samples: firstLineOfSample.size, patients: patients.size }
}
