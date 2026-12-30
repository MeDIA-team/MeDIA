import { expect } from "@playwright/test"

import { expectedColumns, leaves } from "../../app/search/_columns"
import { modelSamples, type ModelSample } from "../../app/search/_model"
import type { MetaFields } from "../../app/search/columns"
import type { Column } from "../../app/search/conditions"
import type { Cell } from "../../app/search/rows.server"
import { EXAMPLE_CONFIG, exampleEntries } from "../example-data"

/**
 * The data that the instance must have: the synthetic data of `tests/example-data.ts`
 * with the default number of patients and the default seed. The tests count each
 * expected value from these data entries, and not with the code of the app.
 */
export const CONFIG = EXAMPLE_CONFIG
export const SAMPLES: ModelSample[] = modelSamples(CONFIG, [...exampleEntries(1000, 1)])
export const ALL_SAMPLES = SAMPLES.length
export const ALL_PATIENTS = new Set(SAMPLES.map((sample) => sample.patientId)).size

/**
 * The meta fields of each data type, counted from the data entries: the names of the
 * values of a data entry that are not a field, in the order of the Unicode code points.
 */
export const META_FIELDS: MetaFields = leaves(CONFIG).map((dataType) => {
  const keys = new Set<string>()
  for (const sample of SAMPLES) {
    for (const name of sample.meta.keys()) {
      const [of, key] = JSON.parse(name) as [string, string]
      if (of === dataType) keys.add(key)
    }
  }
  // The order of the bytes of UTF-8 is the order of the code points.
  return { dataType, keys: [...keys].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b))) }
}).filter((item) => item.keys.length > 0)

/** Every column that the data have, in the order of the columns of a table. */
export const ALL_COLUMNS: Column[] = expectedColumns(CONFIG, META_FIELDS)

/** A number in the form of the views, for example `5,881`. */
export function count(value: number): string {
  return value.toLocaleString("en-US")
}

/** The text of a column in the storage of the browser and in a URL. */
export function tokenOf(column: Column): string {
  if (column.kind === "field") return `f:${column.field}`
  return column.kind === "availability" ? `a:${column.dataType}` : `m:${JSON.stringify([column.dataType, column.key])}`
}

type DataTypes = typeof CONFIG.selector.dataType

/** The `id` and the label of each data type of a tree, without the groups. */
function labelsOf(nodes: DataTypes): [string, string][] {
  return nodes.flatMap((node): [string, string][] => (node.child === undefined ? [[node.id, node.label]] : labelsOf(node.child)))
}

const DATA_TYPE_LABELS = new Map(labelsOf(CONFIG.selector.dataType))

/** The header of a column: the label of the field, the label of the data type, or the label of the data type with the name of the meta field. */
export function headerOf(column: Column): string {
  if (column.kind === "field") return CONFIG.filter.fields.find((field) => field.id === column.field)?.label ?? ""
  const dataType = DATA_TYPE_LABELS.get(column.dataType) ?? ""
  return column.kind === "availability" ? dataType : `${dataType}: ${column.key}`
}

export function headersOf(columns: readonly Column[]): string[] {
  return columns.map(headerOf)
}

/** The largest number of values that a cell of the table shows as they are. */
const SHOWN = 3

/** A text value as a browser shows it in a line: each run of tab characters, newline characters, and spaces is one space. */
export function shownText(value: string): string {
  return value.replace(/[\t\n\r ]+/g, " ")
}

/** The number of characters of the longest text that a cell shows as it is, and of the start and the end of a longer text. */
const LONGEST = 40
const START = 17
const END = 22

/** A text value as a cell of the table shows it: a long text is its start and its end. The long texts of the data have only half-width characters, and a wide character would need another count. */
export function shortened(value: string): string {
  if (value.length <= LONGEST) return shownText(value)
  if (!/^[ -~]*$/.test(value)) throw new Error(`The value ${JSON.stringify(value)} has a character that is not ASCII.`)
  return `${value.slice(0, START)}…${value.slice(-END)}`
}

/**
 * The text of a cell of the table for the values of the cell, in the form of the views.
 *
 * - A cell of a data availability column tells whether the data are available.
 * - A cell without a value has a dash.
 * - A cell of an `integer` field or a `date` field with more values than the table shows has the smallest value and the largest value.
 * - A cell of another column has each value in a line, and the number of the values that the table does not show.
 *   A browser shows a tab character and a newline character of a value as one space.
 *   A long value is its start and its end. The cell of a patient id has the whole text, and the browser cuts the end.
 */
export function cellText(column: Column, cell: Cell): string {
  if (typeof cell === "boolean") return cell ? "Available" : "Not available"
  if (cell.length === 0) return "—"
  const values = cell.map(String)
  const type = column.kind === "field" ? CONFIG.filter.fields.find((field) => field.id === column.field)?.type : "string"
  if (type !== "string") return values.length > SHOWN ? `${values[0] ?? ""} – ${values.at(-1) ?? ""}` : values.join(", ")
  const text = column.kind === "field" && column.field === "patientId" ? shownText : shortened
  return [...values.slice(0, SHOWN).map(text), ...(values.length > SHOWN ? [`${String(values.length - SHOWN)} more`] : [])].join("\n")
}

/**
 * Fails with the first line that differs between a text of the instance and the text
 * that a test counted from the data entries. The export of every row has megabytes, and
 * a failure with the two whole texts has no reason that a person can read.
 *
 * @param reason The text of the failure, before the line that differs.
 */
export function expectSameLines(actual: string, expected: string, reason?: string): void {
  const [actualLines, expectedLines] = [actual.split("\n"), expected.split("\n")]
  const line = expectedLines.findIndex((text, index) => text !== actualLines[index])
  if (line >= 0) expect({ line: line + 1, text: actualLines[line] ?? null }, reason).toEqual({ line: line + 1, text: expectedLines[line] ?? null })
  expect(actualLines.length, reason).toBe(expectedLines.length)
}
