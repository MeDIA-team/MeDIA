import type { Config } from "../data-files/config"
import type { Database, DatabaseFile } from "../database/open.server"

import type { Column, View } from "./conditions"
import { counts, type Counts } from "./counts.server"
import { metaFields } from "./meta-fields.server"
import { patientRows, sampleRows, type Page, type PatientRow, type SampleRow } from "./rows.server"
import { conditionsOf, readState, shownColumns, type MetaFields, type UrlState } from "./state"

interface Shown {
  counts: Counts
  /** The columns of the table, in the order of the cells of a row. */
  columns: readonly Column[]
  /** The number of the page of the rows, from 1. */
  page: number
  /** The number of the last page. A table without a row has one page. */
  lastPage: number
}

/** What a view shows for a state. */
export type ViewResult =
  | (Shown & { view: "patients", rows: PatientRow[] })
  | (Shown & { view: "samples", rows: SampleRow[] })

/**
 * Reads what a view shows for a state.
 *
 * If the state has a page after the last page, then the result has the last page. The
 * number of rows changes with the data and with the selected patients, so a URL from
 * before can have such a page.
 *
 * @param selectedPatients The ids of the selected patients, for the condition on the selected patients.
 */
export async function viewResult(database: Database, view: View, state: UrlState, selectedPatients: readonly string[]): Promise<ViewResult> {
  const conditions = conditionsOf(state, view, selectedPatients)
  const table = state[view]
  const columns = shownColumns(database.config, view, state)

  const counted = await counts(database, view, conditions)
  const total = view === "patients" ? counted.patients : counted.samples
  const lastPage = Math.max(1, Math.ceil(total / table.pageSize))
  const page = Math.min(table.page, lastPage)
  const rows: Page = { columns, sort: table.sort, limit: table.pageSize, offset: (page - 1) * table.pageSize }
  const shown: Shown = { counts: counted, columns, page, lastPage }
  return view === "patients"
    ? { ...shown, view, rows: await patientRows(database, conditions, rows) }
    : { ...shown, view, rows: await sampleRows(database, conditions, rows) }
}

/** What a request of a view gets. */
export type ViewData =
  /**
   * `result` is `null` if the condition on the selected patients is active and the
   * request has no ids. Only the browser has the ids of the selected patients, so the
   * browser sends the ids in another request.
   */
  | { status: "ready", view: View, config: Config, metaFields: MetaFields, state: UrlState, result: ViewResult | null }
  /** The URL has a part that the data in the database file do not have. */
  | { status: "invalidUrl", view: View, problems: string[] }
  /** No load command finished, so the app has no data. */
  | { status: "missing", view: View }
  /** A load command of another version of the app wrote the database file. */
  | { status: "otherFormat", view: View }

export interface ViewResponse {
  /** The status of the HTTP response. */
  httpStatus: number
  data: ViewData
}

/**
 * Answers a request of a view from the content that the database file has now.
 *
 * @param params The query of the URL.
 * @param selectedPatients The ids of the selected patients in the body of the request, or `null` for a request without a body.
 */
export async function loadView(file: DatabaseFile, view: View, params: URLSearchParams, selectedPatients: readonly string[] | null): Promise<ViewResponse> {
  const opened = await file.open()
  if (opened.status !== "ready") return { httpStatus: 503, data: { status: opened.status, view } }
  try {
    const { database } = opened
    const fields = await metaFields(database)
    const read = readState(database.config, fields, params)
    if (!read.ok) return { httpStatus: 400, data: { status: "invalidUrl", view, problems: read.problems } }
    const { state } = read
    const needsIds = view === "samples" && state.selectedPatients && selectedPatients === null
    const result = needsIds ? null : await viewResult(database, view, state, selectedPatients ?? [])
    return { httpStatus: 200, data: { status: "ready", view, config: database.config, metaFields: fields, state, result } }
  } finally {
    // Without the release, a database file that a load command replaced stays open.
    opened.release()
  }
}
