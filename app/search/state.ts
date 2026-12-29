import { dataTypeNodes, type Config, type Field, type FieldType } from "../data-files/config"
import { isDate } from "../data-files/entry"

import { allColumns, columnToken, readToken, sortAfter, type MetaFields } from "./columns"
import { VIEWS, type Column, type Conditions, type DataTypeCondition, type DataTypeMode, type RangeCondition, type Sort, type SortKey, type ValueCondition, type View } from "./conditions"

/** The numbers of rows of a page that a table offers. */
export const PAGE_SIZES = [10, 30, 100] as const
export type PageSize = (typeof PAGE_SIZES)[number]
export const DEFAULT_PAGE_SIZE: PageSize = 30

/** The part of the table of one view that a URL has. The columns of a table are in the storage of the browser. */
export interface TableState {
  /** `null` for the default order of the view. */
  sort: Sort | null
  /** The number of the page, from 1. */
  page: number
  pageSize: PageSize
}

/**
 * The state that a URL has. The URL of a view has the state of the tables of both views,
 * so that the table of a view is the same after a visit to the other view.
 *
 * In a state that `readState` returns, every list has a fixed order: the conditions are
 * in the order of the config file, and the values of a condition are in ascending order.
 * Therefore, two URLs with the same state are the same text.
 */
export interface UrlState {
  values: readonly ValueCondition[]
  ranges: readonly RangeCondition[]
  dataTypes: DataTypeCondition
  /** Whether the condition on the selected patients is active. Only the Samples view has this condition. */
  selectedPatients: boolean
  patients: TableState
  samples: TableState
}

export type ReadState =
  | { ok: true, state: UrlState }
  /** The URL has a part that the data in the database file do not have, or a part that the app does not write. */
  | { ok: false, problems: string[] }

const VALUE = "v."
const MIN = "min."
const MAX = "max."
const NO_VALUE = "none"
const DATA_TYPE = "dt"
const MODE = "mode"
const SELECTED_PATIENTS = "selected"
const TABLE = { patients: "p.", samples: "s." } as const satisfies Record<View, string>
const SORT = "sort"
const DESCENDING = "desc"
const PAGE = "page"
const PAGE_SIZE = "size"
const ON = "1"

const MODES: readonly DataTypeMode[] = ["sample", "patient", "any"]
const DEFAULT_MODE: DataTypeMode = "sample"

/** The fields that have a condition with values: the `string` fields other than `dataType`. */
export function valueFields(config: Config): Field[] {
  return config.filter.fields.filter((field) => field.type === "string" && field.id !== "dataType")
}

/** The `id` values of the data types of the config file, without the groups, in the order of the tree. */
function dataTypeIds(config: Config): string[] {
  return dataTypeNodes(config.selector.dataType).filter((node) => node.child === undefined).map((node) => node.id)
}

/** The state of a URL without a query: no condition, and the default table of each view. */
export function emptyState(): UrlState {
  const table: TableState = { sort: null, page: 1, pageSize: DEFAULT_PAGE_SIZE }
  return { values: [], ranges: [], dataTypes: { ids: [], mode: DEFAULT_MODE }, selectedPatients: false, patients: table, samples: table }
}

function quoted(text: string): string {
  return JSON.stringify(text)
}

/** The order of the Unicode code points, which is the order of text in the views. */
export function byCodePoints(a: string, b: string): number {
  const [left, right] = [Array.from(a), Array.from(b)]
  for (let index = 0; index < Math.min(left.length, right.length); index += 1) {
    const difference = (left[index]?.codePointAt(0) ?? 0) - (right[index]?.codePointAt(0) ?? 0)
    if (difference !== 0) return difference
  }
  return left.length - right.length
}

/** The only value of a name, or `undefined` with a problem if the URL has the name more than one time. */
function single(params: URLSearchParams, name: string, problems: string[]): string | undefined {
  const all = params.getAll(name)
  if (all.length > 1) problems.push(`The URL has ${quoted(name)} more than one time.`)
  return all.length === 1 ? all[0] : undefined
}

/**
 * The limit of a range from the text of a URL or of an input: an integer for an `integer`
 * field, and a date in the form `YYYY-MM-DD` for a `date` field. An empty text is an
 * empty limit, which is `null`. A text that is not a limit of the type is `undefined`.
 */
export function parseLimit(type: FieldType, text: string): number | string | null | undefined {
  if (text === "") return null
  if (type === "integer") return /^(0|-?[1-9][0-9]*)$/.test(text) && Number.isSafeInteger(Number(text)) ? Number(text) : undefined
  return type === "date" && isDate(text) ? text : undefined
}

function readLimit(field: Field, text: string, problems: string[]): number | string | null {
  const limit = parseLimit(field.type, text)
  if (limit !== undefined) return limit
  problems.push(field.type === "integer"
    ? `The limit ${quoted(text)} of the field ${quoted(field.id)} is not an integer.`
    : `The limit ${quoted(text)} of the field ${quoted(field.id)} is not a date in the form YYYY-MM-DD.`)
  return null
}

/** @param columns The texts of every column that the data have. A table sorts its rows by one of these columns. */
function readTable(columns: ReadonlySet<string>, view: View, params: URLSearchParams, problems: string[]): TableState {
  const name = (part: string): string => TABLE[view] + part

  let sort: Sort | null = null
  const sortToken = single(params, name(SORT), problems)
  const descending = single(params, name(DESCENDING), problems)
  if (descending !== undefined && descending !== ON) problems.push(`${quoted(descending)} is not a value of ${quoted(name(DESCENDING))}.`)
  if (sortToken !== undefined) {
    const by = readToken(sortToken)
    const known = by !== null && (by.kind === "matchingSamples" ? view === "patients" : columns.has(sortToken))
    if (known) {
      sort = { by, descending: descending === ON }
    } else {
      problems.push(`The data have no column ${quoted(sortToken)} for the sort order.`)
    }
  } else if (descending !== undefined) {
    problems.push(`The URL has ${quoted(name(DESCENDING))} without ${quoted(name(SORT))}.`)
  }

  let page = 1
  const pageText = single(params, name(PAGE), problems)
  if (pageText !== undefined) {
    if (/^[1-9][0-9]*$/.test(pageText) && Number.isSafeInteger(Number(pageText))) {
      page = Number(pageText)
    } else {
      problems.push(`${quoted(pageText)} is not the number of a page.`)
    }
  }

  let pageSize = DEFAULT_PAGE_SIZE
  const sizeText = single(params, name(PAGE_SIZE), problems)
  if (sizeText !== undefined) {
    const size = PAGE_SIZES.find((candidate) => String(candidate) === sizeText)
    if (size === undefined) {
      problems.push(`${quoted(sizeText)} is not a number of rows of a page.`)
    } else {
      pageSize = size
    }
  }

  return { sort, page, pageSize }
}

/**
 * Reads the state from the query of a URL, and checks the state against the data in the
 * database file.
 *
 * The function ignores a name that the app does not write. For every other part that the
 * data do not have, the function returns a problem, and no state. A view that ignored
 * such a condition would show counts for other conditions than the conditions in the URL.
 */
export function readState(config: Config, metaFields: MetaFields, params: URLSearchParams): ReadState {
  const problems: string[] = []
  const fields = new Map(config.filter.fields.map((field) => [field.id, field]))
  const dataTypes = dataTypeIds(config)

  const fieldOf = (id: string, kind: "values" | "range"): Field | null => {
    const field = fields.get(id)
    if (field === undefined) {
      problems.push(`The data have no field ${quoted(id)}.`)
      return null
    }
    const hasValues = field.type === "string" && field.id !== "dataType"
    const hasRange = field.type !== "string"
    if (kind === "values" ? hasValues : hasRange) return field
    problems.push(kind === "values"
      ? `The field ${quoted(id)} does not have a condition with values.`
      : `The field ${quoted(id)} does not have a range.`)
    return null
  }

  const values = new Map<string, { values: Set<string>, noValue: boolean }>()
  const valuesOf = (id: string) => {
    const found = values.get(id) ?? { values: new Set<string>(), noValue: false }
    values.set(id, found)
    return found
  }
  const ranges = new Map<string, { min: number | string | null, max: number | string | null }>()
  const limits = new Set<string>()
  const selectedDataTypes = new Set<string>()

  for (const [name, value] of params) {
    if (name.startsWith(VALUE)) {
      const field = fieldOf(name.slice(VALUE.length), "values")
      if (field !== null) valuesOf(field.id).values.add(value)
    } else if (name === NO_VALUE) {
      const field = fieldOf(value, "values")
      if (field !== null) valuesOf(field.id).noValue = true
    } else if (name.startsWith(MIN) || name.startsWith(MAX)) {
      const side = name.startsWith(MIN) ? "min" : "max"
      const field = fieldOf(name.slice((side === "min" ? MIN : MAX).length), "range")
      if (field === null) continue
      if (limits.has(name)) problems.push(`The URL has ${quoted(name)} more than one time.`)
      limits.add(name)
      const range = ranges.get(field.id) ?? { min: null, max: null }
      range[side] = readLimit(field, value, problems)
      ranges.set(field.id, range)
    } else if (name === DATA_TYPE) {
      if (dataTypes.includes(value)) {
        selectedDataTypes.add(value)
      } else {
        problems.push(`The data have no data type ${quoted(value)}.`)
      }
    }
  }

  let mode = DEFAULT_MODE
  const modeText = single(params, MODE, problems)
  if (modeText !== undefined) {
    const found = MODES.find((candidate) => candidate === modeText)
    if (found === undefined) {
      problems.push(`${quoted(modeText)} is not a mode of the condition on data types.`)
    } else {
      mode = found
    }
  }

  const selected = single(params, SELECTED_PATIENTS, problems)
  if (selected !== undefined && selected !== ON) problems.push(`${quoted(selected)} is not a value of ${quoted(SELECTED_PATIENTS)}.`)

  const columns = new Set(allColumns(config, metaFields).map(columnToken))
  const patients = readTable(columns, "patients", params, problems)
  const samples = readTable(columns, "samples", params, problems)

  if (problems.length > 0) return { ok: false, problems }
  return {
    ok: true,
    state: {
      values: config.filter.fields.flatMap((field): ValueCondition[] => {
        const found = values.get(field.id)
        if (found === undefined) return []
        return [{ field: field.id, values: [...found.values].sort(byCodePoints), noValue: found.noValue }]
      }),
      ranges: config.filter.fields.flatMap((field): RangeCondition[] => {
        const found = ranges.get(field.id)
        // A range with two empty limits is not a condition.
        return found === undefined || (found.min === null && found.max === null) ? [] : [{ field: field.id, ...found }]
      }),
      dataTypes: { ids: dataTypes.filter((id) => selectedDataTypes.has(id)), mode },
      selectedPatients: selected === ON,
      patients,
      samples,
    },
  }
}

/**
 * Writes the state as the query of a URL. `readState` reads the same state from the query.
 *
 * The query has no name for a part of the state that has the default value, so the URL
 * of a view without a condition has no query.
 */
export function writeState(state: UrlState): URLSearchParams {
  const params = new URLSearchParams()
  for (const id of state.dataTypes.ids) params.append(DATA_TYPE, id)
  if (state.dataTypes.mode !== DEFAULT_MODE) params.set(MODE, state.dataTypes.mode)
  for (const condition of state.values) {
    for (const value of condition.values) params.append(VALUE + condition.field, value)
    if (condition.noValue) params.append(NO_VALUE, condition.field)
  }
  for (const range of state.ranges) {
    if (range.min !== null) params.set(MIN + range.field, String(range.min))
    if (range.max !== null) params.set(MAX + range.field, String(range.max))
  }
  if (state.selectedPatients) params.set(SELECTED_PATIENTS, ON)
  for (const view of VIEWS) {
    const table = state[view]
    const name = (part: string): string => TABLE[view] + part
    if (table.sort !== null) {
      params.set(name(SORT), columnToken(table.sort.by))
      if (table.sort.descending) params.set(name(DESCENDING), ON)
    }
    if (table.page !== 1) params.set(name(PAGE), String(table.page))
    if (table.pageSize !== DEFAULT_PAGE_SIZE) params.set(name(PAGE_SIZE), String(table.pageSize))
  }
  return params
}

/** The path and the query of a view with the state. */
export function hrefOf(view: View, state: UrlState): string {
  return withQuery(`/${view}`, state)
}

/** The state with the conditions of the given state, and with the default table of each view. */
function onlyConditions(state: UrlState): UrlState {
  const { values, ranges, dataTypes, selectedPatients } = state
  return { ...emptyState(), values, ranges, dataTypes, selectedPatients }
}

/** The path of an address with the query of a state. */
function withQuery(path: string, state: UrlState): string {
  const query = writeState(state).toString()
  return `${path}${query === "" ? "" : `?${query}`}`
}

/** The names of a request for the values of a field, next to the names of the conditions. */
export const VALUES_REQUEST = { view: "view", field: "field", text: "text" } as const

/**
 * The address that returns the values of a `string` field that contain the text, with
 * the counts for the conditions of the state. The address has only the conditions of the
 * state, so the address stays the same if only a table changes.
 */
export function valuesHref(view: View, state: UrlState, fieldId: string, text: string): string {
  const params = writeState(onlyConditions(state))
  params.set(VALUES_REQUEST.view, view)
  params.set(VALUES_REQUEST.field, fieldId)
  params.set(VALUES_REQUEST.text, text)
  return `/values?${params.toString()}`
}

/**
 * The address that returns the ids of all rows of a view that match the conditions of
 * the state. Like `valuesHref`, the address has only the conditions of the state.
 */
export function matchingIdsHref(view: View, state: UrlState): string {
  return withQuery(`/matching-ids/${view}`, onlyConditions(state))
}

/**
 * The address that returns the TSV export of a view: the conditions of the state, and
 * the sort order of the table of the view. The export has every row, so the address has
 * no page, and the other view does not change the export.
 */
export function tsvHref(view: View, state: UrlState): string {
  return withQuery(`/tsv/${view}`, withTable(onlyConditions(state), view, { sort: state[view].sort }))
}

/**
 * Whether a request of a view for the query of a URL needs the ids of the selected
 * patients: a request of the Samples view with the active condition on the selected
 * patients. The browser decides with this function, before the browser has the config
 * file that `readState` needs.
 */
export function needsSelectedPatients(view: View, params: URLSearchParams): boolean {
  return view === "samples" && params.get(SELECTED_PATIENTS) === ON
}

/**
 * The conditions of a request of a view.
 *
 * @param selectedPatients The ids of the selected patients, which only the browser has.
 */
export function conditionsOf(state: UrlState, view: View, selectedPatients: readonly string[]): Conditions {
  return {
    values: state.values,
    ranges: state.ranges,
    dataTypes: state.dataTypes,
    selectedPatients: view === "samples" && state.selectedPatients ? selectedPatients : null,
  }
}

/** The state with a change to the table of one view. */
export function withTable(state: UrlState, view: View, changed: Partial<TableState>): UrlState {
  return view === "patients"
    ? { ...state, patients: { ...state.patients, ...changed } }
    : { ...state, samples: { ...state.samples, ...changed } }
}

/**
 * The sort order after a press on the header of a column: ascending, then descending,
 * and then the default order of the view.
 */
export function nextSort(current: Sort | null, by: SortKey): Sort | null {
  if (current === null || columnToken(current.by) !== columnToken(by)) return { by, descending: false }
  return current.descending ? null : { by, descending: true }
}

/**
 * The address that a view moves to after a change of its columns, or `null` for a view
 * that stays at its address. The view moves if its table sorted the rows by a column that
 * the table does not show any more. The table then has the default order, from the first page.
 *
 * @param columns The columns of the table of the view after the change.
 */
export function hrefAfterColumns(view: View, state: UrlState, columns: readonly Column[]): string | null {
  const { sort } = state[view]
  const after = sortAfter(columns, sort)
  return after === sort ? null : hrefOf(view, withTable(state, view, { sort: after, page: 1 }))
}

/**
 * The state with other conditions. Other conditions give other rows, so the table of each
 * view starts at the first page.
 */
function withConditions(state: UrlState, changed: Partial<Pick<UrlState, "values" | "ranges" | "dataTypes" | "selectedPatients">>): UrlState {
  return { ...state, ...changed, patients: { ...state.patients, page: 1 }, samples: { ...state.samples, page: 1 } }
}

/** The conditions in the order of the fields of the config file, which is the order in a state that `readState` returns. */
function inFieldOrder<T extends { field: string }>(config: Config, conditions: readonly T[]): T[] {
  return config.filter.fields.flatMap((field) => conditions.filter((condition) => condition.field === field.id))
}

/**
 * The state after one value joins or leaves the condition of a `string` field.
 *
 * @param value A value of the field, or `null` for "no value".
 * @param selected Whether the condition has the value after the change.
 */
export function withValue(config: Config, state: UrlState, fieldId: string, value: string | null, selected: boolean): UrlState {
  const current = state.values.find((condition) => condition.field === fieldId) ?? { field: fieldId, values: [], noValue: false }
  const others = current.values.filter((other) => other !== value)
  const changed: ValueCondition = value === null
    ? { ...current, noValue: selected }
    : { ...current, values: selected ? [...others, value].sort(byCodePoints) : others }
  // A condition without a value and without "no value" is not a condition.
  const conditions = [...state.values.filter((condition) => condition.field !== fieldId), changed]
    .filter((condition) => condition.values.length > 0 || condition.noValue)
  return withConditions(state, { values: inFieldOrder(config, conditions) })
}

/** The state with the two limits as the range of an `integer` field or a `date` field. Two empty limits remove the range. */
export function withRange(config: Config, state: UrlState, fieldId: string, min: number | string | null, max: number | string | null): UrlState {
  const ranges = [...state.ranges.filter((range) => range.field !== fieldId), { field: fieldId, min, max }]
    .filter((range) => range.min !== null || range.max !== null)
  return withConditions(state, { ranges: inFieldOrder(config, ranges) })
}

/**
 * The state after one data type joins or leaves the condition on data types.
 *
 * @param selected Whether the condition has the data type after the change.
 */
export function withDataType(config: Config, state: UrlState, id: string, selected: boolean): UrlState {
  const ids = dataTypeIds(config).filter((other) => (other === id ? selected : state.dataTypes.ids.includes(other)))
  return withConditions(state, { dataTypes: { ...state.dataTypes, ids } })
}

/** The state with another mode of the condition on data types. */
export function withMode(state: UrlState, mode: DataTypeMode): UrlState {
  return withConditions(state, { dataTypes: { ...state.dataTypes, mode } })
}

/** The state with the condition on the selected patients active or not active. */
export function withSelectedPatients(state: UrlState, active: boolean): UrlState {
  return withConditions(state, { selectedPatients: active })
}

/**
 * The state without the condition of one field. Without a data type, the mode of the
 * condition on data types is not a condition, so the mode stays.
 */
export function withoutCondition(state: UrlState, fieldId: string): UrlState {
  return withConditions(state, {
    values: state.values.filter((condition) => condition.field !== fieldId),
    ranges: state.ranges.filter((range) => range.field !== fieldId),
    dataTypes: fieldId === "dataType" ? { ...state.dataTypes, ids: [] } : state.dataTypes,
  })
}

/**
 * The state without a condition: without the conditions of the fields, and without the
 * condition on the selected patients. The selected patients stay selected, and the tables
 * keep their sort orders.
 */
export function withoutConditions(state: UrlState): UrlState {
  return withConditions(state, { values: [], ranges: [], dataTypes: { ...state.dataTypes, ids: [] }, selectedPatients: false })
}
