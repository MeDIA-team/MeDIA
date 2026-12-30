import { dataTypeIds, type Config } from "../data-files/config"
import type { Database, Row } from "../database/open.server"

import type { Column, Conditions, Sort, View } from "./conditions"
import { matchedSamples, tableColumn } from "./matched.server"
import { createParameters, type Parameters } from "./parameters.server"

/**
 * The content of one cell.
 *
 * - A column of a field: the different values, in ascending order. An `integer` field
 *   has numbers, and a `date` field has texts in the form `YYYY-MM-DD`.
 * - A data availability column: whether the row has a data entry of the data type.
 * - A column of a meta field: the different values as texts, in ascending order.
 */
export type Cell = string[] | number[] | boolean

export interface SampleRow {
  patientId: string
  sampleId: string
  /** One cell for each column of the request, in the order of the request. */
  cells: Cell[]
}

export interface PatientRow {
  patientId: string
  /** The number of samples of the patient that match the conditions. */
  matchingSamples: number
  /** The number of all samples of the patient. */
  samples: number
  /** One cell for each column of the request, in the order of the request. */
  cells: Cell[]
}

/** The part of the matching rows that a request reads. */
export interface Page {
  columns: readonly Column[]
  /** `null` for the default order of the view. */
  sort: Sort | null
  /** The largest number of rows. */
  limit: number
  /** The number of rows before the first row. */
  offset: number
}

/** The rows of a view that one query reads, and the order of the rows. */
export interface ShownRequest {
  view: View
  conditions: Conditions
  /**
   * `null` for the rows that match the conditions. With ids, the rows are the rows with
   * these ids, also the rows that do not match the conditions: patient ids for the
   * Patients view, and sample ids for the Samples view.
   */
  selected: readonly string[] | null
  /** `null` for the default order of the view. */
  sort: Sort | null
  /** `null` for all rows. */
  page: { limit: number, offset: number } | null
}

/** The column of the table `meta` that identifies a row of the view. */
export const ROW_ID = { patients: "patient_id", samples: "sample_id" } as const satisfies Record<View, string>

/** The default order of a view, on a row `row`. Every other order uses the default order for the rows with the same value. */
function defaultOrder(view: View, row: string): string {
  return view === "patients" ? `${row}.patient_id` : `${row}.patient_id, ${row}.sample_id`
}

/**
 * The value that the rows are sorted by, on a row `row` of the table of the view.
 *
 * For a cell with more than one value, the ascending order uses the smallest value, and
 * the descending order uses the largest value. The value of a row without a value is
 * NULL, and the order puts NULL last in both directions.
 */
function sortValue(config: Config, view: View, sort: Sort, row: string, parameters: Parameters): string {
  const { by } = sort
  const pick = sort.descending ? "max" : "min"
  switch (by.kind) {
    case "field": {
      const column = tableColumn(config, view, by.field)
      return column.list ? `list_${pick}(${row}.${column.name})` : `${row}.${column.name}`
    }
    case "availability":
      return availability(config, by.dataType, row, parameters)
    case "meta":
      return `(SELECT ${pick}(x.value) FROM meta x WHERE x.${ROW_ID[view]} = ${row}.${ROW_ID[view]} AND x.data_type = ${parameters.text(by.dataType)} AND x.key = ${parameters.text(by.key)})`
    case "matchingSamples":
      if (view !== "patients") throw new Error("Only the Patients view has the number of matching samples.")
      return `${row}.matching`
  }
}

/** Whether the row `row` of the table of a view has a data entry of the data type. */
export function availability(config: Config, dataType: string, row: string, parameters: Parameters): string {
  // No row has a data type that the config file does not have.
  return dataTypeIds(config).includes(dataType) ? `list_contains(${row}.data_types, ${parameters.text(dataType)})` : "FALSE"
}

/** The content of a cell of a column of a field or of a data availability column, on a row `row` of the table of the view. */
function cell(config: Config, view: View, column: Exclude<Column, { kind: "meta" }>, row: string, parameters: Parameters): string {
  if (column.kind === "availability") return availability(config, column.dataType, row, parameters)
  const { name, list } = tableColumn(config, view, column.field)
  return list ? `${row}.${name}` : `[${row}.${name}]`
}

/**
 * The text of a query that returns one row for each column of a meta field in `columns`:
 * `i`, the index of the column in `columns`, `data_type`, and `key`.
 *
 * A query joins the table `meta` to these rows one time for all columns. With one join
 * for each column, the time and the memory of the query grow much faster than the
 * number of columns.
 */
export function metaColumns(columns: readonly Column[], parameters: Parameters): string {
  // The database has no meta field with a text that is not valid Unicode text.
  const found = columns.flatMap((column, index) => (column.kind === "meta" && column.dataType.isWellFormed() && column.key.isWellFormed() ? [{ ...column, index }] : []))
  return `SELECT unnest(CAST([${found.map((column) => column.index).join(", ")}] AS INTEGER[])) AS i, unnest(${parameters.texts(found.map((column) => column.dataType))}) AS data_type, unnest(${parameters.texts(found.map((column) => column.key))}) AS key`
}

/**
 * Adds the cells of the columns of meta fields to the rows of a page.
 *
 * The query reads the meta fields of only the rows of the page. Therefore, the time does
 * not grow with the number of matching rows.
 */
async function addMetaCells(database: Database, view: View, columns: readonly Column[], rows: Row[]): Promise<void> {
  const indexes = columns.flatMap((column, index) => (column.kind === "meta" ? [index] : []))
  if (indexes.length === 0 || rows.length === 0) return
  const id = ROW_ID[view]
  const parameters = createParameters()
  const found = await parameters.run(database, `
    SELECT x.${id} AS id, w.i, list(DISTINCT x.value ORDER BY x.value) AS cell
    FROM meta x JOIN (${metaColumns(columns, parameters)}) w ON w.data_type = x.data_type AND w.key = x.key
    WHERE x.${id} IN ${parameters.ids(rows.map((row) => row[id] as string))}
    GROUP BY x.${id}, w.i`)
  const cells = new Map(found.map((row) => [JSON.stringify([row.id, Number(row.i)]), row.cell]))
  for (const row of rows) {
    for (const index of indexes) row[`c${index}`] = cells.get(JSON.stringify([row[id], index])) ?? []
  }
}

function decodeCell(config: Config, column: Column, value: unknown): Cell {
  if (column.kind === "availability") return value === true
  const values = value as string[]
  return column.kind === "field" && tableColumn(config, "samples", column.field).field.type === "integer" ? values.map(Number) : values
}

/**
 * The text of a query that returns the rows of the table of a view that a request lists.
 * A row of the Patients view also has `matching`, the number of samples of the patient
 * that match the conditions.
 */
function listedRows(config: Config, request: ShownRequest, parameters: Parameters): string {
  const { view, conditions, selected } = request
  if (view === "samples") {
    return selected === null
      ? matchedSamples(config, view, conditions, parameters)
      : `SELECT s.* FROM sample s WHERE s.sample_id IN ${parameters.ids(selected)}`
  }
  const matching = `(SELECT patient_id, count(*) AS matching FROM (${matchedSamples(config, view, conditions, parameters)}) GROUP BY patient_id) h ON h.patient_id = p.patient_id`
  return selected === null
    ? `SELECT p.*, h.matching FROM patient p JOIN ${matching}`
    // A selected patient without a matching sample has the number 0.
    : `SELECT p.*, coalesce(h.matching, 0) AS matching FROM patient p LEFT JOIN ${matching} WHERE p.patient_id IN ${parameters.ids(selected)}`
}

export interface Shown {
  /**
   * The start of a query, which defines `shown`: the rows of the table of the view that
   * the request shows. A row of the Patients view also has `matching`.
   */
  with: string
  /**
   * The order of the request, for a query that reads the rows `r` of `shown`. A query
   * that joins `shown` sorts its result, because a join does not promise to keep the
   * order of its rows.
   */
  order: string
}

/**
 * The rows that a request shows: the rows of one page, or all rows.
 *
 * The function throws for a request that the config file does not allow.
 */
export function shownRows(config: Config, request: ShownRequest, parameters: Parameters): Shown {
  const { view, sort, page } = request
  const order = (row: string): string => {
    const first = sort === null ? "" : `sort_value ${sort.descending ? "DESC" : "ASC"} NULLS LAST, `
    return first + defaultOrder(view, row)
  }
  const sorted = sort === null ? "" : `, ${sortValue(config, view, sort, "l", parameters)} AS sort_value`
  const paged = page === null ? "" : ` ORDER BY ${order("l")} LIMIT ${parameters.count(page.limit)} OFFSET ${parameters.count(page.offset)}`
  return {
    with: `WITH listed AS (${listedRows(config, request, parameters)}), shown AS (SELECT l.*${sorted} FROM listed l${paged})`,
    order: order("r"),
  }
}

/**
 * Reads one page of the rows of a view that match the conditions.
 *
 * The query first finds the rows of the page, and then reads the cells of only these
 * rows. Therefore, the time for the columns does not grow with the number of matching rows.
 */
async function pageRows(database: Database, view: View, conditions: Conditions, page: Page): Promise<Row[]> {
  const { config } = database
  const parameters = createParameters()
  const shown = shownRows(config, { view, conditions, selected: null, sort: page.sort, page }, parameters)
  const cells = page.columns.map((column, index) => (column.kind === "meta" ? "" : `, ${cell(config, view, column, "r", parameters)} AS c${index}`)).join("")
  const rows = await parameters.run(database, `
    ${shown.with}
    SELECT r.patient_id${view === "patients" ? ", r.matching, r.samples" : ", r.sample_id"}${cells}
    FROM shown r
    ORDER BY ${shown.order}`)
  await addMetaCells(database, view, page.columns, rows)
  return rows
}

function cellsOf(config: Config, page: Page, row: Row): Cell[] {
  return page.columns.map((column, index) => decodeCell(config, column, row[`c${index}`]))
}

/** One page of the Samples view: the samples that match the conditions. */
export async function sampleRows(database: Database, conditions: Conditions, page: Page): Promise<SampleRow[]> {
  const rows = await pageRows(database, "samples", conditions, page)
  return rows.map((row) => ({ patientId: row.patient_id as string, sampleId: row.sample_id as string, cells: cellsOf(database.config, page, row) }))
}

/**
 * One page of the Patients view: the patients that have at least one sample that matches
 * the conditions. A cell has the values of all samples of the patient, also of the
 * samples that do not match the conditions.
 */
export async function patientRows(database: Database, conditions: Conditions, page: Page): Promise<PatientRow[]> {
  const rows = await pageRows(database, "patients", conditions, page)
  return rows.map((row) => ({
    patientId: row.patient_id as string,
    matchingSamples: Number(row.matching),
    samples: Number(row.samples),
    cells: cellsOf(database.config, page, row),
  }))
}

/**
 * The ids of all rows of a view that match the conditions, in the default order of the
 * view: the patient ids for the Patients view, and the sample ids for the Samples view.
 */
export async function matchingIds(database: Database, view: View, conditions: Conditions): Promise<string[]> {
  const parameters = createParameters()
  const matched = matchedSamples(database.config, view, conditions, parameters)
  const rows = await parameters.run(database, view === "patients"
    ? `WITH matched AS (${matched}) SELECT DISTINCT patient_id AS id FROM matched ORDER BY id`
    : `WITH matched AS (${matched}) SELECT sample_id AS id FROM matched m ORDER BY ${defaultOrder(view, "m")}`)
  return rows.map((row) => row.id as string)
}
