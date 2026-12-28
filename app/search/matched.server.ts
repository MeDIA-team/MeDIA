import { dataTypeNodes, type Config, type Field } from "../data-files/config"
import { isDate } from "../data-files/entry"
import { fieldColumns } from "../database/schema"

import type { Conditions, DataTypeCondition, RangeCondition, ValueCondition, View } from "./conditions"
import type { Parameters } from "./parameters.server"

/** The column of a field in the table `sample` or in the table `patient`. */
export interface TableColumn {
  field: Field
  name: string
  /** Whether a cell is a list of values. A cell that is not a list has exactly one value. */
  list: boolean
}

/**
 * The column of a field in the table that has the rows of a view: the table `patient`
 * for the Patients view, and the table `sample` for the Samples view.
 */
export function tableColumn(config: Config, view: View, fieldId: string): TableColumn {
  const field = config.filter.fields.find((candidate) => candidate.id === fieldId)
  if (field === undefined) throw new Error(`The config file has no field with the id ${JSON.stringify(fieldId)}.`)
  if (fieldId === "patientId") return { field, name: "patient_id", list: false }
  if (fieldId === "sampleId") return view === "patients" ? { field, name: "sample_ids", list: true } : { field, name: "sample_id", list: false }
  if (fieldId === "dataType") return { field, name: "data_types", list: true }
  const column = fieldColumns(config).find((candidate) => candidate.field.id === fieldId)
  if (column === undefined) throw new Error(`The field ${JSON.stringify(fieldId)} has no column.`)
  return { field, name: column.column, list: true }
}

/** The `id` values of the data types of the config file, without the groups. */
export function dataTypeIds(config: Config): string[] {
  return dataTypeNodes(config.selector.dataType).filter((node) => node.child === undefined).map((node) => node.id)
}

function valueTest(config: Config, condition: ValueCondition, parameters: Parameters): string | null {
  if (condition.values.length === 0 && !condition.noValue) return null
  const column = tableColumn(config, "samples", condition.field)
  if (column.field.type !== "string" || column.field.id === "dataType") {
    throw new Error(`The field ${JSON.stringify(condition.field)} does not have a condition with values.`)
  }
  const tests: string[] = []
  if (condition.values.length > 0) {
    tests.push(column.list
      ? `list_has_any(s.${column.name}, ${parameters.texts(condition.values)})`
      : `s.${column.name} IN (SELECT unnest(${parameters.texts(condition.values)}))`)
  }
  // Every sample has a patient id and a sample id, so "no value" of these fields matches no sample.
  if (condition.noValue && column.list) tests.push(`len(s.${column.name}) = 0`)
  return tests.length === 0 ? "FALSE" : `(${tests.join(" OR ")})`
}

function rangeTest(config: Config, condition: RangeCondition, parameters: Parameters): string | null {
  if (condition.min === null && condition.max === null) return null
  const column = tableColumn(config, "samples", condition.field)
  const type = column.field.type
  if (type === "string") throw new Error(`The field ${JSON.stringify(condition.field)} does not have a range.`)
  const limit = (value: number | string): string => {
    if (type === "integer") {
      if (typeof value !== "number") throw new Error(`The limit ${JSON.stringify(value)} is not an integer.`)
      return parameters.integer(value)
    }
    if (typeof value !== "string" || !isDate(value)) throw new Error(`The limit ${JSON.stringify(value)} is not a date in the form YYYY-MM-DD.`)
    return `CAST(${parameters.text(value)} AS DATE)`
  }
  const tests = [
    ...(condition.min === null ? [] : [`x >= ${limit(condition.min)}`]),
    ...(condition.max === null ? [] : [`x <= ${limit(condition.max)}`]),
  ]
  // The sample matches if one of its values is in the range. A sample without a value has an empty list.
  return `len(list_filter(s.${column.name}, lambda x: ${tests.join(" AND ")})) > 0`
}

/**
 * The test, on a row `s` of the table `sample`, of the conditions of all fields other
 * than `dataType`, and of the condition on the selected patients.
 */
export function fieldTests(config: Config, view: View, conditions: Conditions, parameters: Parameters): string {
  const tests = [
    ...conditions.values.map((condition) => valueTest(config, condition, parameters)),
    ...conditions.ranges.map((condition) => rangeTest(config, condition, parameters)),
  ].filter((test) => test !== null)
  // Only the Samples view has the condition on the selected patients.
  if (view === "samples" && conditions.selectedPatients !== null) {
    tests.push(`s.patient_id IN (SELECT unnest(${parameters.texts(conditions.selectedPatients)}))`)
  }
  return tests.length === 0 ? "TRUE" : tests.join(" AND ")
}

export interface DataTypeTests {
  /** The test on a row `s` of the table `sample`. */
  sample: string
  /**
   * In the mode "All in one patient", the test on the samples of one patient that passed
   * the test `sample` and the tests of the other fields: together, the samples have all
   * selected data types. In the other modes, `null`.
   */
  patient: string | null
}

/** The tests of the condition on data types. */
export function dataTypeTests(config: Config, condition: DataTypeCondition, parameters: Parameters): DataTypeTests {
  if (condition.ids.length === 0) return { sample: "TRUE", patient: null }
  const known = new Set(dataTypeIds(config))
  const ids = [...new Set(condition.ids)]
  const selected = ids.filter((id) => known.has(id))
  // No sample has a data type that the config file does not have.
  if (selected.length === 0 || (condition.mode !== "any" && selected.length < ids.length)) return { sample: "FALSE", patient: null }
  const list = parameters.texts(selected)
  if (condition.mode === "sample") return { sample: `list_has_all(s.data_types, ${list})`, patient: null }
  if (condition.mode === "any") return { sample: `list_has_any(s.data_types, ${list})`, patient: null }
  return { sample: `list_has_any(s.data_types, ${list})`, patient: `list_has_all(flatten(list(data_types)), ${list})` }
}

/** The text of a query that returns the rows of the table `sample` that match the conditions. */
export function matchedSamples(config: Config, view: View, conditions: Conditions, parameters: Parameters): string {
  const fields = fieldTests(config, view, conditions, parameters)
  const dataTypes = dataTypeTests(config, conditions.dataTypes, parameters)
  const tested = `SELECT s.* FROM sample s WHERE ${fields} AND ${dataTypes.sample}`
  if (dataTypes.patient === null) return tested
  return `
    WITH tested AS (${tested})
    SELECT t.* FROM tested t
    WHERE t.patient_id IN (SELECT patient_id FROM tested GROUP BY patient_id HAVING ${dataTypes.patient})`
}

/** The conditions without the conditions of one field. */
export function withoutField(conditions: Conditions, fieldId: string): Conditions {
  return {
    ...conditions,
    values: conditions.values.filter((condition) => condition.field !== fieldId),
    ranges: conditions.ranges.filter((condition) => condition.field !== fieldId),
  }
}
