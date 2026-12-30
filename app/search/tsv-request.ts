import { browserTexts, type StoredTexts } from "../browser-storage"

import type { View } from "./conditions"
import { readColumns } from "./stored-columns"
import { readSelected } from "./stored-selection"
import { isTexts, readBody, readTableBody, type TableBody } from "./view-request"

/**
 * The name of the field of the form that has the body of a request for a TSV export, as
 * JSON. A form cannot send JSON as the body of its request, so the JSON is the value of
 * one field.
 */
export const TSV_FIELD = "body"

/**
 * The rows of a TSV export.
 *
 * - `matching`: All rows that match the conditions.
 * - `selected`: Only the selected rows of the view, also the selected rows that do not match the conditions.
 */
export type TsvRows = "matching" | "selected"

/**
 * The name of the frame that receives the answer to a request of one export button. A
 * request ends an earlier request to the same frame that has no answer yet, so each button
 * has a frame of its own.
 */
export function tsvFrameName(view: View, rows: TsvRows): string {
  return `tsv-export-${view}-${rows}`
}

/** The state of the browser that a request for a TSV export has in its body. */
export interface TsvBody extends TableBody {
  /**
   * The ids of the selected rows of the view for an export of only the selected rows:
   * patient ids for the Patients view, and sample ids for the Samples view. `null` for
   * an export of all rows that match the conditions.
   */
  rows: readonly string[] | null
  /** The time of the browser at the request, in the form of `fileTime`, for the name of the file. */
  time: string
}

/**
 * The time in the form `YYYY-MM-DDTHHMMSS`, in the time zone of the browser. The name of
 * the file of an export has this time, so that a person finds the file by the time on
 * the clock of the person.
 */
export function fileTime(date: Date): string {
  const digits = (value: number, length = 2): string => String(value).padStart(length, "0")
  const day = `${digits(date.getFullYear(), 4)}-${digits(date.getMonth() + 1)}-${digits(date.getDate())}`
  return `${day}T${digits(date.getHours())}${digits(date.getMinutes())}${digits(date.getSeconds())}`
}

/**
 * The name of the file of a TSV export. The name of an export of only the selected rows
 * has `selected`, so that a person tells the file from an export of all matching rows.
 *
 * @param rows The rows of the export.
 * @param time A text in the form of `fileTime`. The name is a part of a header of the response, and such a text has only digits, `-`, and `T`.
 */
export function tsvFileName(view: View, rows: TsvRows, time: string): string {
  return `MeDIA_${view}_${rows === "selected" ? "selected_" : ""}${time}.tsv`
}

/** The body of a request for a TSV export, or `null` for a value that the app does not send. */
export function readTsvBody(value: unknown): TsvBody | null {
  const body = readTableBody(value)
  if (body === null) return null
  const { rows = null, time } = value as { rows?: unknown, time?: unknown }
  if (rows !== null && !isTexts(rows)) return null
  if (typeof time !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{6}$/.test(time)) return null
  return { ...body, rows, time }
}

/**
 * The value of the JSON in the field `TSV_FIELD` of the form of a request, or `undefined`
 * for a body that is not a form with this one field.
 *
 * The function does not use `formData()`. `formData()` creates objects for each field of
 * a body, so a body with very many fields would use all the memory of the web server.
 *
 * @throws The response of `readBody` for a body that is too large.
 */
export async function formBodyOf(request: Request): Promise<unknown> {
  try {
    const bytes = new Uint8Array(await (await readBody(request)).arrayBuffer())
    // A form writes a space as `+`, and `+` as `%2B`. The bytes are changed in place,
    // because a replacement in a text with very many `+` uses much more memory than the text.
    for (let at = bytes.indexOf(0x2B); at !== -1; at = bytes.indexOf(0x2B, at + 1)) bytes[at] = 0x20
    const text = new TextDecoder().decode(bytes)
    const start = `${TSV_FIELD}=`
    if (!text.startsWith(start) || text.includes("&")) return undefined
    // `decodeURIComponent` throws for a `%` without two hexadecimal digits, and for bytes that are not UTF-8.
    return JSON.parse(decodeURIComponent(text.slice(start.length))) as unknown
  } catch (error) {
    if (error instanceof Response) throw error
    return undefined
  }
}

/**
 * The body of a request for a TSV export, with the state of a browser.
 *
 * The export has the columns of the table of the view. Like every other request, the
 * body has the ids of the selected patients only for the condition on the selected patients.
 *
 * @param onlySelectedPatients Whether the condition on the selected patients is active.
 * @param now The time of the request.
 */
export function storedTsvBody(view: View, rows: TsvRows, onlySelectedPatients: boolean, now: Date, stored: StoredTexts = browserTexts): TsvBody {
  return {
    columns: readColumns(stored, view),
    selectedPatients: view === "samples" && onlySelectedPatients ? readSelected(stored, "patients") : [],
    rows: rows === "selected" ? readSelected(stored, view) : null,
    time: fileTime(now),
  }
}

const problemListeners = new Set<(view: View, rows: TsvRows) => void>()

/**
 * Calls the listener each time the web server answers a request for a TSV export with
 * something other than a file. The answer goes to a frame of the page and not to the code
 * that sent the request, so a view listens here.
 *
 * The listener gets the view and the rows of the export button of the request, so that a
 * view tells the problem next to that button.
 *
 * @returns The function that stops the calls.
 */
export function onTsvProblem(listener: (view: View, rows: TsvRows) => void): () => void {
  problemListeners.add(listener)
  return () => {
    problemListeners.delete(listener)
  }
}

/** Tells the listeners that the web server answered a request of an export button with something other than a file. */
export function reportTsvProblem(view: View, rows: TsvRows): void {
  for (const listener of problemListeners) listener(view, rows)
}
