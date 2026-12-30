import { dataTypeIds } from "../data-files/config"
import type { Database } from "../database/open.server"

import type { Conditions, View } from "./conditions"
import { dataTypeTests, fieldTests, matchedSamples, tableColumn, withoutField } from "./matched.server"
import { createParameters, type Parameters } from "./parameters.server"
import { valueFields } from "./state"

export interface Counts {
  /** The number of patients that have at least one sample that matches the conditions. */
  patients: number
  /** The number of samples that match the conditions. */
  samples: number
  /** The number of patients in the database file. */
  allPatients: number
  /** The number of samples in the database file. */
  allSamples: number
}

/** The counts that a view shows in the Conditions pane. */
export async function counts(database: Database, view: View, conditions: Conditions): Promise<Counts> {
  const parameters = createParameters()
  const [row] = await parameters.run(database, `
    WITH matched AS (${matchedSamples(database.config, view, conditions, parameters)})
    SELECT
      (SELECT count(DISTINCT patient_id) FROM matched) AS patients,
      (SELECT count(*) FROM matched) AS samples,
      (SELECT count(*) FROM patient) AS all_patients,
      (SELECT count(*) FROM sample) AS all_samples`)
  return {
    patients: Number(row?.patients),
    samples: Number(row?.samples),
    allPatients: Number(row?.all_patients),
    allSamples: Number(row?.all_samples),
  }
}

/**
 * The number of the given rows of a view that do not match the conditions. The database
 * file does not have every id: a load command can remove a row that a person selected
 * before. Such a row does not match.
 *
 * @param ids The ids of the rows: patient ids for the Patients view, and sample ids for the Samples view.
 */
export async function notMatchingCount(database: Database, view: View, conditions: Conditions, ids: readonly string[]): Promise<number> {
  if (ids.length === 0) return 0
  const parameters = createParameters()
  const id = view === "patients" ? "patient_id" : "sample_id"
  const [row] = await parameters.run(database, `
    WITH matched AS (${matchedSamples(database.config, view, conditions, parameters)})
    SELECT count(DISTINCT ${id}) AS matching FROM matched WHERE ${id} IN ${parameters.ids(ids)}`)
  return new Set(ids).size - Number(row?.matching)
}

/** The number of all samples of the given patients, also of the samples that do not match the conditions of a view. */
export async function samplesOfPatients(database: Database, patientIds: readonly string[]): Promise<number> {
  const parameters = createParameters()
  const [row] = await parameters.run(database, `SELECT count(*) AS samples FROM sample WHERE patient_id IN ${parameters.ids(patientIds)}`)
  return Number(row?.samples)
}

export interface ValueCount {
  value: string
  /** The number of rows of the view that match if the value is the only value in the condition of the field. */
  count: number
}

export interface FieldValues {
  /** The values of the field that contain the text, in ascending order, up to the limit. */
  values: ValueCount[]
  /** The number of different values of the field that contain the text. */
  total: number
  /** The values of the conditions of the field, in the order of the conditions. */
  selected: ValueCount[]
  /** The number of rows of the view that match if "no value" is the only value in the condition of the field. */
  noValue: number
}

export interface ValueSearch {
  /** The text that a listed value contains. Every value contains the empty text. */
  contains: string
  /** The largest number of listed values. */
  limit: number
}

const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"

/**
 * The test of a query: the value contains the text, without regard to the case of the
 * ASCII letters. The search ignores only the case of the ASCII letters, so the result
 * does not depend on the rules of a language.
 *
 * `lower` is fast, and `lower` changes only the ASCII letters of a value that has only
 * ASCII characters: such a value has as many bytes as characters. `translate` changes
 * only the ASCII letters of every value, and `translate` is many times slower. Therefore,
 * the test uses `translate` only for a value with another character.
 */
function containsText(value: string, text: string, parameters: Parameters): string {
  const lowered = text.replace(/[A-Z]/g, (letter) => letter.toLowerCase())
  return `contains(CASE WHEN strlen(${value}) = length(${value}) THEN lower(${value}) ELSE translate(${value}, '${UPPER}', '${UPPER.toLowerCase()}') END, ${parameters.text(lowered)})`
}

/**
 * The values of a `string` field for the conditions of a view, with the counts.
 *
 * The values are the values that the field has in the database file, also the values
 * that no row has with the current conditions. Therefore, the list of the values does
 * not change while the conditions change.
 *
 * The count of a value does not use the conditions of the field itself. The field
 * `dataType` has other rules, which `dataTypeCounts` follows.
 */
export async function fieldValues(database: Database, view: View, conditions: Conditions, fieldId: string, search: ValueSearch): Promise<FieldValues> {
  const { config } = database
  const column = tableColumn(config, "samples", fieldId)
  if (column.field.type !== "string" || fieldId === "dataType") throw new Error(`The field ${JSON.stringify(fieldId)} does not have a list of values.`)

  const listing = createParameters()
  const source = fieldId === "patientId"
    ? "SELECT patient_id AS value FROM patient"
    : column.list ? `SELECT DISTINCT unnest(${column.name}) AS value FROM sample` : `SELECT ${column.name} AS value FROM sample`
  const contains = search.contains === "" ? "TRUE" : containsText("value", search.contains, listing)
  const [found] = await listing.run(database, `
    WITH found AS (SELECT value FROM (${source}) WHERE ${contains})
    SELECT
      (SELECT count(*) FROM found) AS total,
      (SELECT list(value ORDER BY value) FROM (SELECT value FROM found ORDER BY value LIMIT ${listing.count(search.limit)})) AS listed`)
  const listed = (found?.listed ?? []) as string[]
  const selected = conditions.values.filter((condition) => condition.field === fieldId).flatMap((condition) => condition.values)

  // The samples that match the conditions of the other fields. One row for each value of
  // a sample, and one row with NULL for a sample without a value.
  const counting = createParameters()
  const dataTypes = dataTypeTests(config, conditions.dataTypes, counting)
  const value = column.list ? `unnest(CASE WHEN len(s.${column.name}) = 0 THEN [NULL] ELSE s.${column.name} END)` : `s.${column.name}`
  const rows = await counting.run(database, `
    WITH valued AS (
      SELECT s.patient_id, s.data_types, ${value} AS value
      FROM sample s
      WHERE ${fieldTests(config, view, withoutField(conditions, fieldId), counting)} AND ${dataTypes.sample}),
    counted AS (
      SELECT value, patient_id, count(*) AS samples
      FROM valued
      WHERE value IS NULL OR value IN (SELECT unnest(${counting.texts([...listed, ...selected])}))
      GROUP BY value, patient_id
      ${dataTypes.patient === null ? "" : `HAVING ${dataTypes.patient}`})
    SELECT value, sum(samples) AS samples, count(*) AS patients FROM counted GROUP BY value`)
  const countOf = new Map(rows.map((row) => [row.value as string | null, Number(view === "patients" ? row.patients : row.samples)]))
  const counted = (list: readonly string[]): ValueCount[] => list.map((item) => ({ value: item, count: countOf.get(item) ?? 0 }))
  return { values: counted(listed), total: Number(found?.total), selected: counted(selected), noValue: countOf.get(null) ?? 0 }
}

/**
 * The `id` values of the `string` fields that have, in the database file, a sample
 * without a value. "No value" of another field matches no sample, with any conditions.
 *
 * Every sample has a patient id and a sample id, and the field `dataType` has no
 * "no value", so the result has none of the three fields.
 */
export async function fieldsWithoutValue(database: Database): Promise<string[]> {
  const { config } = database
  const columns = valueFields(config)
    .map((field) => tableColumn(config, "samples", field.id))
    .filter((column) => column.list)
  if (columns.length === 0) return []
  const [row] = await database.query(`SELECT ${columns.map((column, index) => `bool_or(len(${column.name}) = 0) AS c${index}`).join(", ")} FROM sample`)
  return columns.filter((_, index) => row?.[`c${index}`] === true).map((column) => column.field.id)
}

/**
 * The count of each data type of the config file for the conditions of a view.
 *
 * In the mode "Any", the count of a data type does not use the condition on data types,
 * in the same way as the count of a value of another field. In the modes "All in one
 * sample" and "All in one patient", each selected data type makes the result smaller, so
 * the count of a data type is the number of matching rows that have the data type.
 */
export async function dataTypeCounts(database: Database, view: View, conditions: Conditions): Promise<Map<string, number>> {
  const { config } = database
  const counted = conditions.dataTypes.mode === "any" ? { ...conditions, dataTypes: { ...conditions.dataTypes, ids: [] } } : conditions
  const parameters = createParameters()
  const rows = await parameters.run(database, `
    WITH matched AS (${matchedSamples(config, view, counted, parameters)})
    SELECT id, count(*) AS samples, count(DISTINCT patient_id) AS patients
    FROM (SELECT patient_id, unnest(data_types) AS id FROM matched)
    GROUP BY id`)
  const countOf = new Map(rows.map((row) => [row.id as string, Number(view === "patients" ? row.patients : row.samples)]))
  return new Map(dataTypeIds(config).map((id) => [id, countOf.get(id) ?? 0]))
}
