import { dataTypeNodes, type Config, type DataTypeNode, type Field } from "../data-files/config"

import type { Column, Sort, SortKey, View } from "./conditions"

/** The names of the meta fields of one data type, in ascending order. */
export interface DataTypeMetaFields {
  /** The `id` of the data type. */
  dataType: string
  keys: readonly string[]
}

/** The meta fields that the data entries of the database file have. A data type without a meta field is absent. */
export type MetaFields = readonly DataTypeMetaFields[]

const FIELD_TOKEN = "f:"
const AVAILABILITY_TOKEN = "a:"
const META_TOKEN = "m:"
const MATCHING_SAMPLES_TOKEN = "n"

/** The fields that a table can show as a column. The data availability columns show the data types of a row. */
export function columnFields(config: Config): Field[] {
  return config.filter.fields.filter((field) => field.id !== "dataType")
}

/**
 * The text of a column or of a sort key, in a URL and in the storage of the browser.
 *
 * An `id` and the name of a meta field can have any character, so no character can
 * separate the two parts of a column of a meta field. Therefore, the two parts are a
 * JSON array.
 */
export function columnToken(key: SortKey): string {
  switch (key.kind) {
    case "field":
      return FIELD_TOKEN + key.field
    case "availability":
      return AVAILABILITY_TOKEN + key.dataType
    case "meta":
      return META_TOKEN + JSON.stringify([key.dataType, key.key])
    case "matchingSamples":
      return MATCHING_SAMPLES_TOKEN
  }
}

/** The column or the sort key of a text that `columnToken` wrote, or `null` for another text. */
export function readToken(token: string): SortKey | null {
  if (token === MATCHING_SAMPLES_TOKEN) return { kind: "matchingSamples" }
  if (token.startsWith(FIELD_TOKEN)) return { kind: "field", field: token.slice(FIELD_TOKEN.length) }
  if (token.startsWith(AVAILABILITY_TOKEN)) return { kind: "availability", dataType: token.slice(AVAILABILITY_TOKEN.length) }
  if (!token.startsWith(META_TOKEN)) return null
  let parts: unknown
  try {
    parts = JSON.parse(token.slice(META_TOKEN.length))
  } catch {
    return null
  }
  if (!Array.isArray(parts) || parts.length !== 2) return null
  const [dataType, key] = parts as unknown[]
  return typeof dataType === "string" && typeof key === "string" ? { kind: "meta", dataType, key } : null
}

function columnsOfDataType(keysOf: ReadonlyMap<string, readonly string[]>, dataType: string): Column[] {
  return [
    { kind: "availability", dataType },
    ...(keysOf.get(dataType) ?? []).map((key): Column => ({ kind: "meta", dataType, key })),
  ]
}

/**
 * The columns of an item of the tree of the data types, in the order of the columns of a
 * table. A data type has its data availability column, and then one column for each of
 * its meta fields. A group has the columns of every data type of the group.
 */
function columnsOfNode(metaFields: MetaFields, node: DataTypeNode): Column[] {
  const keysOf = new Map(metaFields.map((item) => [item.dataType, item.keys]))
  return dataTypeNodes([node]).filter((item) => item.child === undefined).flatMap((item) => columnsOfDataType(keysOf, item.id))
}

/**
 * The columns of one kind of an item of the tree of the data types: the data availability
 * columns, or the columns of the meta fields. The Columns pane has one tree for each kind,
 * so that the checkbox of a group does not show the meta fields with the data availability.
 */
export function nodeColumns(metaFields: MetaFields, node: DataTypeNode, kind: "availability" | "meta"): Column[] {
  return columnsOfNode(metaFields, node).filter((column) => column.kind === kind)
}

/**
 * Every column that the data have, in the order of the columns of a table: the fields in
 * the order of the config file, and then the columns of the data types in the order of
 * the tree. A person chooses columns with checkboxes, so a table has one fixed order.
 */
export function allColumns(config: Config, metaFields: MetaFields): Column[] {
  return [
    ...columnFields(config).map((field): Column => ({ kind: "field", field: field.id })),
    ...config.selector.dataType.flatMap((node) => columnsOfNode(metaFields, node)),
  ]
}

/**
 * The columns of a view for a person who chose no columns: every field that a table can
 * show. The Patients view does not show `sampleId`, because a patient can have many samples.
 */
export function defaultColumns(config: Config, view: View): Column[] {
  return columnFields(config)
    .filter((field) => view === "samples" || field.id !== "sampleId")
    .map((field) => ({ kind: "field", field: field.id }))
}

/**
 * The columns of the table of a view, from the texts of the chosen columns.
 *
 * The texts come from the storage of a browser, which a load command does not change.
 * Therefore, the function ignores a text that is not a column of the data, and does not
 * fail. The result has each column one time, in the order of the columns of a table.
 *
 * @param tokens The texts of the chosen columns, or `null` for a person who chose no columns.
 */
export function chosenColumns(config: Config, metaFields: MetaFields, view: View, tokens: readonly string[] | null): Column[] {
  if (tokens === null) return defaultColumns(config, view)
  const chosen = new Set(tokens)
  return allColumns(config, metaFields).filter((column) => chosen.has(columnToken(column)))
}

/**
 * The texts that the browser stores for the columns of a view, or `null` for the columns
 * of a person who chose no columns. With `null`, the view of a config file with another
 * field shows the other field.
 */
export function tokensOf(config: Config, view: View, columns: readonly Column[]): string[] | null {
  return sameColumns(columns, defaultColumns(config, view)) ? null : columns.map(columnToken)
}

/** Whether two lists have the same columns in the same order. */
export function sameColumns(a: readonly Column[], b: readonly Column[]): boolean {
  return a.length === b.length && a.every((column, index) => columnToken(column) === columnToken(b[index] ?? { kind: "matchingSamples" }))
}

/** The number of the given columns that are among the chosen columns. */
export function shownCount(chosen: readonly Column[], columns: readonly Column[]): number {
  const tokens = new Set(chosen.map(columnToken))
  return columns.filter((column) => tokens.has(columnToken(column))).length
}

/** Whether a table shows all, none, or some of the columns of a checkbox. */
export type CheckState = "on" | "off" | "mixed"

/** The state of a checkbox for the columns. A checkbox without a column is off. */
export function checkState(chosen: readonly Column[], columns: readonly Column[]): CheckState {
  const shown = shownCount(chosen, columns)
  if (shown === 0) return "off"
  return shown === columns.length ? "on" : "mixed"
}

/**
 * The columns of a table after a press on a checkbox for the columns.
 *
 * A press on a checkbox that is off or mixed shows every column of the checkbox, and a
 * press on a checkbox that is on removes every column of the checkbox. A mixed checkbox
 * does not return to its mix, so a second press removes also the columns of the mix.
 *
 * @param all Every column that the data have, in the order of the columns of a table.
 * @param columns The columns of the checkbox.
 */
export function pressed(all: readonly Column[], chosen: readonly Column[], columns: readonly Column[]): Column[] {
  const shown = checkState(chosen, columns) !== "on"
  const changed = new Set(columns.map(columnToken))
  const before = new Set(chosen.map(columnToken))
  return all.filter((column) => {
    const token = columnToken(column)
    return changed.has(token) ? shown : before.has(token)
  })
}

/**
 * The sort order of a table after a change of its columns: the default order if the table
 * does not show the column of the sort order any more. A table marks the sort order in
 * the header of a column, so an order by a column that is not in sight has no mark.
 */
export function sortAfter(columns: readonly Column[], sort: Sort | null): Sort | null {
  if (sort === null || sort.by.kind === "matchingSamples") return sort
  const by = columnToken(sort.by)
  return columns.some((column) => columnToken(column) === by) ? sort : null
}
