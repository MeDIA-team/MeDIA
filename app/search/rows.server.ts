import type { Config } from "../data-files/config"
import type { Database, Row } from "../database/open.server"

import type { Column, Conditions, Sort, View } from "./conditions"
import { dataTypeIds, matchedSamples, tableColumn } from "./matched.server"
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

/** The column of the table `meta` that identifies a row of the view. */
const ROW_ID = { patients: "patient_id", samples: "sample_id" } as const satisfies Record<View, string>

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
      return "h.matching"
  }
}

function availability(config: Config, dataType: string, row: string, parameters: Parameters): string {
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
 * The join that gives the cells of a column of a meta field to the rows `r` of the page.
 *
 * The join reads the meta fields of only the rows of the page. A subquery for each row
 * would have the same result, but DuckDB would collect the values of all rows of the
 * table `meta` for the meta field before DuckDB picks the rows of the page.
 */
function metaCells(view: View, column: Extract<Column, { kind: "meta" }>, name: string, parameters: Parameters): string {
  const id = ROW_ID[view]
  return `
    LEFT JOIN (
      SELECT x.${id} AS id, list(DISTINCT x.value ORDER BY x.value) AS cell FROM meta x
      WHERE x.data_type = ${parameters.text(column.dataType)} AND x.key = ${parameters.text(column.key)} AND x.${id} IN (SELECT ${id} FROM paged)
      GROUP BY x.${id}
    ) ${name} ON ${name}.id = r.${id}`
}

function decodeCell(config: Config, column: Column, value: unknown): Cell {
  if (column.kind === "availability") return value === true
  const values = value as string[]
  return column.kind === "field" && tableColumn(config, "samples", column.field).field.type === "integer" ? values.map(Number) : values
}

/**
 * Reads one page of the rows of a view.
 *
 * The query first finds the rows of the page, and then reads the cells of only these
 * rows. Therefore, the time for the columns does not grow with the number of matching rows.
 */
async function pageRows(database: Database, view: View, conditions: Conditions, page: Page): Promise<Row[]> {
  const { config } = database
  const parameters = createParameters()
  // The page has the rows in the order, and the last step sorts the rows of the page
  // again, because a join does not promise to keep the order of its rows.
  const order = (row: string): string => {
    const first = page.sort === null ? "" : `sort_value ${page.sort.descending ? "DESC" : "ASC"} NULLS LAST, `
    return first + defaultOrder(view, row)
  }
  const sorted = (row: string): string => (page.sort === null ? "" : `, ${sortValue(config, view, page.sort, row, parameters)} AS sort_value`)
  const source = view === "patients"
    ? `SELECT p.*, h.matching${sorted("p")}
       FROM patient p
       JOIN (SELECT patient_id, count(*) AS matching FROM matched GROUP BY patient_id) h ON h.patient_id = p.patient_id
       ORDER BY ${order("p")}`
    : `SELECT m.*${sorted("m")} FROM matched m ORDER BY ${order("m")}`
  const joins: string[] = []
  const cells = page.columns.map((column, index) => {
    if (column.kind !== "meta") return `, ${cell(config, view, column, "r", parameters)} AS c${index}`
    joins.push(metaCells(view, column, `m${index}`, parameters))
    return `, coalesce(m${index}.cell, CAST([] AS VARCHAR[])) AS c${index}`
  }).join("")
  return parameters.run(database, `
    WITH matched AS (${matchedSamples(config, view, conditions, parameters)}),
    paged AS (${source} LIMIT ${parameters.count(page.limit)} OFFSET ${parameters.count(page.offset)})
    SELECT r.patient_id${view === "patients" ? ", r.matching, r.samples" : ", r.sample_id"}${cells}
    FROM paged r${joins.join("")}
    ORDER BY ${order("r")}`)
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
