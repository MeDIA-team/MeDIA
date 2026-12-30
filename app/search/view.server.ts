import type { Config } from "../data-files/config"
import type { Database, DatabaseFile } from "../database/open.server"

import { chosenColumns, type MetaFields } from "./columns"
import { VIEWS, type Column, type Conditions, type View } from "./conditions"
import { counts, dataTypeCounts, fieldValues, fieldsWithoutValue, notMatchingCount, samplesOfPatients, type Counts, type FieldValues, type ValueCount } from "./counts.server"
import { metaFields } from "./meta-fields.server"
import { matchingIds, patientRows, sampleRows, type Page, type PatientRow, type SampleRow } from "./rows.server"
import { VALUES_REQUEST, conditionsOf, readState, valueFields, type UrlState } from "./state"
import type { TsvBody } from "./tsv-request"
import { tsv } from "./tsv.server"
import type { SelectionBody, ViewBody } from "./view-request"

/** The largest number of values of a field that a view lists. */
export const LISTED_VALUES = 30

/** The values that a view offers for the condition of one `string` field, with the counts. */
export interface FieldCounts {
  /** The `id` of the field. */
  field: string
  /**
   * Every value of the field in ascending order, or `null` for a field with more than
   * `LISTED_VALUES` values. For such a field, a person enters text, and the view asks for
   * the values that contain the text.
   */
  values: ValueCount[] | null
  /** The values of the condition of the field, in the order of the condition. */
  selected: ValueCount[]
  /** The count of "no value", or `null` for a field that has a value in every sample of the database file. */
  noValue: number | null
}

/** The counts that a view shows next to the values of the conditions. */
export interface ValueCounts {
  /** The count of each data type of the config file, in the order of the tree. */
  dataTypes: { id: string, count: number }[]
  /** One item for each `string` field other than `dataType`, in the order of the config file. */
  fields: FieldCounts[]
}

/**
 * Waits for the end of every query, also after one query fails, and then fails with the
 * first failure. A request releases the database file after its last query, so no query
 * of the request can run after the function returns.
 */
export async function allEnded<T extends readonly unknown[]>(queries: { [K in keyof T]: Promise<T[K]> }): Promise<T> {
  const ended = await Promise.allSettled(queries)
  const failed = ended.find((query) => query.status === "rejected")
  if (failed !== undefined) throw failed.reason instanceof Error ? failed.reason : new Error(String(failed.reason))
  return ended.map((query) => (query.status === "fulfilled" ? query.value : undefined)) as unknown as T
}

/** Reads the counts that a view shows next to the values of the conditions. The queries run at the same time. */
export async function valueCounts(database: Database, view: View, conditions: Conditions): Promise<ValueCounts> {
  const fields = valueFields(database.config)
  const [dataTypes, withoutValue, values] = await allEnded<[Map<string, number>, string[], FieldValues[]]>([
    dataTypeCounts(database, view, conditions),
    fieldsWithoutValue(database),
    allEnded<FieldValues[]>(fields.map((field) => fieldValues(database, view, conditions, field.id, { contains: "", limit: LISTED_VALUES }))),
  ])
  return {
    dataTypes: [...dataTypes].map(([id, count]) => ({ id, count })),
    fields: fields.flatMap((field, index): FieldCounts[] => {
      const found = values[index]
      if (found === undefined) return []
      return [{
        field: field.id,
        values: found.total > LISTED_VALUES ? null : found.values,
        selected: found.selected,
        noValue: withoutValue.includes(field.id) ? found.noValue : null,
      }]
    }),
  }
}

interface Shown {
  counts: Counts
  valueCounts: ValueCounts
  /** The number of the selected rows of the request that do not match the conditions. */
  selectedNotMatching: number
  /** The number of all samples of the selected patients, or `null` for a result without the condition on the selected patients. */
  samplesOfSelectedPatients: number | null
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
 * @param columns The columns of the table, in the order of the cells of a row.
 * @param selectedPatients The ids of the selected patients, for the condition on the selected patients.
 * @param selectedRows The ids of the selected rows of the view, for the number of the selected rows that do not match.
 */
export async function viewResult(database: Database, view: View, state: UrlState, columns: readonly Column[], selectedPatients: readonly string[], selectedRows: readonly string[] = []): Promise<ViewResult> {
  const conditions = conditionsOf(state, view, selectedPatients)
  const table = state[view]

  const counted = await counts(database, view, conditions)
  const total = view === "patients" ? counted.patients : counted.samples
  const lastPage = Math.max(1, Math.ceil(total / table.pageSize))
  const page = Math.min(table.page, lastPage)
  const request: Page = { columns, sort: table.sort, limit: table.pageSize, offset: (page - 1) * table.pageSize }
  const shown = async (): Promise<Shown> => {
    const [values, selectedNotMatching, samplesOfSelectedPatients] = await allEnded<[ValueCounts, number, number | null]>([
      valueCounts(database, view, conditions),
      notMatchingCount(database, view, conditions, selectedRows),
      conditions.selectedPatients === null ? Promise.resolve(null) : samplesOfPatients(database, conditions.selectedPatients),
    ])
    return { counts: counted, valueCounts: values, selectedNotMatching, samplesOfSelectedPatients, columns, page, lastPage }
  }
  if (view === "patients") {
    const [rows, others] = await allEnded<[PatientRow[], Shown]>([patientRows(database, conditions, request), shown()])
    return { ...others, view, rows }
  }
  const [rows, others] = await allEnded<[SampleRow[], Shown]>([sampleRows(database, conditions, request), shown()])
  return { ...others, view, rows }
}

/** Why a request gets no answer from the data. */
type Refusal =
  /** The URL has a part that the data in the database file do not have. */
  | { status: "invalidUrl", problems: string[] }
  /** No load command finished, so the app has no data. */
  | { status: "missing" }
  /** A load command of another version of the app wrote the database file. */
  | { status: "otherFormat" }

/** What a request of a view gets. */
export type ViewData =
  | { status: "ready", view: View, config: Config, metaFields: MetaFields, state: UrlState, result: ViewResult }
  | (Refusal & { view: View })

export interface ViewResponse {
  /** The status of the HTTP response. */
  httpStatus: number
  data: ViewData
}

interface Opened {
  database: Database
  metaFields: MetaFields
  state: UrlState
}

interface Refused {
  answered: false
  httpStatus: number
  refusal: Refusal
}

type Answered<T> = { answered: true, answer: T } | Refused

/**
 * Opens the content that the database file has now, and reads the state in the query of
 * the URL.
 *
 * The caller calls `release` after its last query. Without the release, a database file
 * that a load command replaced stays open. A request that the function refuses reads no
 * data, so the function releases the database file itself.
 */
async function openFor(file: DatabaseFile, params: URLSearchParams): Promise<{ answered: true, opened: Opened, release: () => void } | Refused> {
  const opened = await file.open()
  if (opened.status !== "ready") return { answered: false, httpStatus: 503, refusal: { status: opened.status } }
  try {
    const { database } = opened
    const fields = await metaFields(database)
    const read = readState(database.config, fields, params)
    if (read.ok) return { answered: true, opened: { database, metaFields: fields, state: read.state }, release: opened.release }
    opened.release()
    return { answered: false, httpStatus: 400, refusal: { status: "invalidUrl", problems: read.problems } }
  } catch (error) {
    opened.release()
    throw error
  }
}

/**
 * Answers a request from the content that the database file has now, and from the state
 * in the query of the URL.
 */
async function answerFrom<T>(file: DatabaseFile, params: URLSearchParams, answer: (opened: Opened) => Promise<T>): Promise<Answered<T>> {
  const request = await openFor(file, params)
  if (!request.answered) return request
  try {
    return { answered: true, answer: await answer(request.opened) }
  } finally {
    request.release()
  }
}

/**
 * Answers a request for the result of a view.
 *
 * The columns come from the storage of a browser, so the answer has only the columns that
 * the data have, and no problem for another column.
 *
 * @param params The query of the URL.
 * @param body The body of the request. A body without ids has no selected patient, so no sample matches the condition on the selected patients.
 */
export async function loadView(file: DatabaseFile, view: View, params: URLSearchParams, body: ViewBody): Promise<ViewResponse> {
  const response = await answerFrom(file, params, async ({ database, metaFields: fields, state }): Promise<ViewData> => {
    const columns = chosenColumns(database.config, fields, view, body.columns)
    const result = await viewResult(database, view, state, columns, body.selectedPatients, body.selectedRows)
    return { status: "ready", view, config: database.config, metaFields: fields, state, result }
  })
  if (response.answered) return { httpStatus: 200, data: response.answer }
  return { httpStatus: response.httpStatus, data: { ...response.refusal, view } }
}

/** What a request for the values of a field gets. */
export type ValuesData =
  /** The values of the field that contain the text. */
  | { status: "ready", field: string, text: string, values: FieldValues }
  | Refusal

export interface ValuesResponse {
  /** The status of the HTTP response. */
  httpStatus: number
  data: ValuesData
}

/**
 * Answers a request for the values of a `string` field that contain a text, with the
 * counts for the conditions of the URL. The answer has up to `LISTED_VALUES` values.
 *
 * @param params The query of the URL: the conditions of a view, and the names of `VALUES_REQUEST`.
 * @param body The body of the request.
 */
export async function loadValues(file: DatabaseFile, params: URLSearchParams, body: SelectionBody): Promise<ValuesResponse> {
  const response = await answerFrom(file, params, async ({ database, state }): Promise<ValuesResponse> => {
    const viewText = params.get(VALUES_REQUEST.view)
    const fieldId = params.get(VALUES_REQUEST.field)
    const view = VIEWS.find((candidate) => candidate === viewText)
    const field = valueFields(database.config).find((candidate) => candidate.id === fieldId)
    if (view === undefined || field === undefined) {
      const problems = [
        ...(view === undefined ? [`${JSON.stringify(viewText)} is not a view.`] : []),
        ...(field === undefined ? [`The data have no field ${JSON.stringify(fieldId)} with a list of values.`] : []),
      ]
      return { httpStatus: 400, data: { status: "invalidUrl", problems } }
    }
    const text = params.get(VALUES_REQUEST.text) ?? ""
    const values = await fieldValues(database, view, conditionsOf(state, view, body.selectedPatients), field.id, { contains: text, limit: LISTED_VALUES })
    return { httpStatus: 200, data: { status: "ready", field: field.id, text, values } }
  })
  return response.answered ? response.answer : { httpStatus: response.httpStatus, data: response.refusal }
}

/** What a request for the ids of the matching rows of a view gets. */
export type MatchingIdsData =
  /** The ids of all rows of the view that match the conditions: patient ids for the Patients view, and sample ids for the Samples view. */
  | { status: "ready", ids: string[] }
  | Refusal

export interface MatchingIdsResponse {
  /** The status of the HTTP response. */
  httpStatus: number
  data: MatchingIdsData
}

/**
 * Answers a request for the ids of all rows of a view that match the conditions of the
 * URL. A view selects all matching rows with these ids, also the rows of the other pages.
 *
 * @param params The query of the URL.
 * @param body The body of the request.
 */
export async function loadMatchingIds(file: DatabaseFile, view: View, params: URLSearchParams, body: SelectionBody): Promise<MatchingIdsResponse> {
  const response = await answerFrom(file, params, async ({ database, state }): Promise<MatchingIdsData> => {
    return { status: "ready", ids: await matchingIds(database, view, conditionsOf(state, view, body.selectedPatients)) }
  })
  return response.answered ? { httpStatus: 200, data: response.answer } : { httpStatus: response.httpStatus, data: response.refusal }
}

/** What a request for a TSV export gets. */
export type TsvData =
  /**
   * The text of the file in UTF-8, in parts. The export reads the database file until
   * the caller reads the last part, or until the caller cancels `file`.
   */
  | { status: "ready", file: ReadableStream<Uint8Array> }
  | Refusal

export interface TsvResponse {
  /** The status of the HTTP response. */
  httpStatus: number
  data: TsvData
}

/**
 * The parts of a text as the body of a response.
 *
 * The body asks for the next part only after the caller reads a part, so a slow download
 * does not fill the memory of the web server. `end` runs one time: after the last part,
 * after a failure, or when the caller cancels the body, which the web server does for a
 * person who stops the download.
 *
 * @param first The first part, which the caller of this function read already, or `undefined` for a text without a part.
 * @param end Ends the work for the body.
 */
function responseBody(first: string | undefined, parts: AsyncGenerator<string, void, void>, end: () => void): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  let ready = first
  let ended = false
  const endOnce = async (): Promise<void> => {
    if (ended) return
    ended = true
    try {
      // A generator that did not reach its end stops its query here.
      await parts.return()
    } finally {
      end()
    }
  }
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        let part = ready
        ready = undefined
        if (part === undefined) {
          const next = await parts.next()
          if (next.done === true) {
            await endOnce()
            controller.close()
            return
          }
          part = next.value
        }
        controller.enqueue(encoder.encode(part))
      } catch (error) {
        // Also for a part that arrives after the caller cancelled the body: a cancelled body refuses a part.
        await endOnce()
        controller.error(error)
      }
    },
    cancel: endOnce,
  })
}

/**
 * Answers a request for the TSV export of a view: the rows for the conditions and the
 * sort order of the URL, with the columns of the table of the view.
 *
 * The answer comes after the first part of the export. Therefore, a request that the
 * query cannot answer fails here, and gets a status of a failure, and not a part of a file.
 *
 * The export keeps the database file open after the function returns, until the end of
 * `file`. A response always reads `file` to the end or cancels `file`.
 *
 * @param params The query of the URL.
 * @param body The body of the request. A body without rows asks for all rows that match the conditions.
 */
export async function loadTsv(file: DatabaseFile, view: View, params: URLSearchParams, body: TsvBody): Promise<TsvResponse> {
  const request = await openFor(file, params)
  if (!request.answered) return { httpStatus: request.httpStatus, data: request.refusal }
  const { database, metaFields: fields, state } = request.opened
  try {
    const parts = tsv(database, {
      view,
      conditions: conditionsOf(state, view, body.selectedPatients),
      selected: body.rows,
      columns: chosenColumns(database.config, fields, view, body.columns),
      sort: state[view].sort,
    })
    const first = await parts.next()
    return { httpStatus: 200, data: { status: "ready", file: responseBody(first.done === true ? undefined : first.value, parts, request.release) } }
  } catch (error) {
    request.release()
    throw error
  }
}
