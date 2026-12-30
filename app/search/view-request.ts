import { browserTexts, type StoredTexts } from "../browser-storage"

import type { View } from "./conditions"
import { needsSelectedPatients } from "./state"
import { readColumns } from "./stored-columns"
import { SELECTED_KEY, parseSelected } from "./stored-selection"
import type { MatchingIdsData, ValuesData, ViewData } from "./view.server"

/** The path of the address that answers a request for the result of a view. */
export function resultPath(view: View): string {
  return `/result/${view}`
}

/**
 * The selected patients in the body of a request. The web server has no other way to get
 * the ids, because the ids are in the storage of the browser.
 */
export interface SelectionBody {
  /**
   * The ids of the selected patients, for a request with the condition on the selected
   * patients. A request without the condition has no id, because the web server does not
   * use the ids, and the ids of many patients are a large body.
   */
  selectedPatients: readonly string[]
}

/**
 * The state of the browser that a request for the rows of a view has in its body. The
 * web server has no other way to get this state, because the state is not in the URL.
 */
export interface TableBody extends SelectionBody {
  /** The texts of the chosen columns of the view, or `null` for a person who chose no columns. */
  columns: readonly string[] | null
}

/** The state of the browser that a request for the result of a view has in its body. */
export interface ViewBody extends TableBody {
  /**
   * The ids of the selected rows of the view, of which the web server counts the rows that
   * do not match the conditions: patient ids for the Patients view, and sample ids for the
   * Samples view.
   */
  selectedRows: readonly string[]
}

/** Whether the value of a body is a list of texts. */
export function isTexts(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string")
}

/** The selected patients of the body of a request, or `null` for a value that the app does not send. A body without ids has no selected patient. */
export function readSelectionBody(value: unknown): SelectionBody | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null
  const { selectedPatients = null } = value as { selectedPatients?: unknown }
  if (selectedPatients === null) return { selectedPatients: [] }
  return isTexts(selectedPatients) ? { selectedPatients } : null
}

/** The part of the body of a request that has the state of a table, or `null` for a value that the app does not send. */
export function readTableBody(value: unknown): TableBody | null {
  const selection = readSelectionBody(value)
  if (selection === null) return null
  const { columns = null } = value as { columns?: unknown }
  if (columns === null) return { ...selection, columns: null }
  return isTexts(columns) ? { ...selection, columns } : null
}

/** The body of a request for the result of a view, or `null` for a value that the app does not send. A body without ids of rows has no selected row. */
export function readViewBody(value: unknown): ViewBody | null {
  const table = readTableBody(value)
  if (table === null) return null
  const { selectedRows = null } = value as { selectedRows?: unknown }
  if (selectedRows === null) return { ...table, selectedRows: [] }
  return isTexts(selectedRows) ? { ...table, selectedRows } : null
}

/** The largest body of a request that the web server reads, in bytes. */
export const BODY_LIMIT = 64 * 2 ** 20

/**
 * The whole body of a request, as a response that has the headers of the request.
 *
 * At the limit, the read stops and does not cancel the body, because a cancel closes the
 * connection before the client gets the answer.
 *
 * @throws A response with the status 413 for a body that is larger than `BODY_LIMIT`. The
 * router answers the request with a response that an action throws.
 */
export async function readBody(request: Request): Promise<Response> {
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  for await (const chunk of request.body?.values({ preventCancel: true }) ?? []) {
    size += chunk.byteLength
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- The router answers the request with a thrown response.
    if (size > BODY_LIMIT) throw new Response(`The body of the request is larger than ${BODY_LIMIT / 2 ** 20} MiB.`, { status: 413 })
    chunks.push(chunk)
  }
  return new Response(new Blob(chunks), { headers: request.headers })
}

/**
 * The value of the body of a request, or `undefined` for a body that is not JSON.
 *
 * @throws The response of `readBody` for a body that is too large.
 */
export async function bodyOf(request: Request): Promise<unknown> {
  try {
    return await (await readBody(request)).json() as unknown
  } catch (error) {
    if (error instanceof Response) throw error
    return undefined
  }
}

/**
 * The address of a request to the web server: the address with the origin of the page.
 *
 * A page that a person opened with `http://<user name>:<password>@<host>/` keeps the
 * two values in its address, and an address without an origin gets the two values from
 * the address of the page. A browser refuses a `fetch` request to an address with the
 * two values. The origin of a page never has the two values.
 */
function requestAddress(href: string): string {
  return new URL(href, window.location.origin).href
}

/** The failure of a request that the web server answered with something other than an answer of the app. */
export class ResponseError extends Error {
  readonly status: number

  /** @param what What the request asked for. */
  constructor(what: string, status: number) {
    super(`The web server answered the request for ${what} with the status ${String(status)}.`)
    this.status = status
  }
}

/**
 * Sends a body to an address of the web server, and returns the answer.
 *
 * @param what What the request asks for, for the text of a failure.
 * @param signal Ends the request, for a person who moves on before the answer arrives.
 */
async function post<T>(href: string, body: unknown, signal: AbortSignal, what: string): Promise<T> {
  const response = await fetch(requestAddress(href), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  })
  // The web server answers a request of the app with JSON, also for a URL with a problem and for an app without data.
  if (!(response.headers.get("Content-Type") ?? "").includes("application/json")) {
    throw new ResponseError(what, response.status)
  }
  return await response.json() as T
}

/**
 * Asks the web server for the result of a view.
 *
 * @param search The query of the URL of the view, which has the conditions and the tables.
 */
export function requestView(view: View, search: string, body: ViewBody, signal: AbortSignal): Promise<ViewData> {
  return post(resultPath(view) + search, body, signal, "the result of the view")
}

/**
 * Asks the web server for the values of a field that contain a text.
 *
 * @param href The address of `valuesHref`.
 */
export function requestValues(href: string, body: SelectionBody, signal: AbortSignal): Promise<ValuesData> {
  return post(href, body, signal, "the values of the field")
}

/**
 * Asks the web server for the ids of all rows of a view that match the conditions.
 *
 * @param href The address of `matchingIdsHref`.
 */
export function requestMatchingIds(href: string, body: SelectionBody, signal: AbortSignal): Promise<MatchingIdsData> {
  return post(href, body, signal, "the ids of the matching rows")
}

/** The result of a view for the state of a browser. */
export interface StoredView {
  data: ViewData
  /**
   * The text of the storage with the selected patients whose ids the request had, or
   * `null` for a request without ids. While the result depends on the selected patients,
   * a view with another text in the storage shows the result of other patients.
   */
  patientsText: string | null
  /**
   * The text of the storage with the selected rows of the view whose ids the request had.
   * The result has the number of these rows that do not match the conditions.
   */
  selectedText: string | null
}

/**
 * Asks the web server for the result of a view, with the state of a browser.
 *
 * @param request The request of the router for the address of the view.
 */
export async function requestStoredView(view: View, request: Request, stored: StoredTexts = browserTexts): Promise<StoredView> {
  const { search } = new URL(request.url)
  const patientsText = needsSelectedPatients(view, new URLSearchParams(search)) ? stored.read(SELECTED_KEY.patients) : null
  const selectedText = stored.read(SELECTED_KEY[view])
  const body: ViewBody = { columns: readColumns(stored, view), selectedPatients: parseSelected(patientsText), selectedRows: parseSelected(selectedText) }
  return { data: await requestView(view, search, body, request.signal), patientsText, selectedText }
}
