import { dataTypeNodes, type Config } from "../data-files/config"
import { byCodePoints } from "../database/_expected"

import type { Column, Conditions, Sort, ValueCondition, View } from "./conditions"
import type { Counts, FieldValues, ValueSearch } from "./counts.server"
import type { Cell, Page, PatientRow, SampleRow } from "./rows.server"

/**
 * The expected results of the search, from the data entries and the rules of
 * `docs/search.md`. The functions use no query and no code of the search.
 */

type Value = string | number

export interface ModelSample {
  patientId: string
  sampleId: string
  /** The different values of each field, by the `id` of the field. */
  values: Map<string, Value[]>
  dataTypes: Set<string>
  /** The different values of each meta field as texts, by the data type and the name of the meta field. */
  meta: Map<string, Set<string>>
}

function metaKey(dataType: string, key: string): string {
  return JSON.stringify([dataType, key])
}

/** The samples of the data entries: the data entries with the same `sampleId` are one sample. */
export function modelSamples(config: Config, entries: readonly Record<string, unknown>[]): ModelSample[] {
  const fieldIds = config.filter.fields.map((field) => field.id)
  const samples = new Map<string, ModelSample>()
  for (const entry of entries) {
    const sampleId = String(entry.sampleId)
    const sample = samples.get(sampleId) ?? { patientId: String(entry.patientId), sampleId, values: new Map<string, Value[]>(), dataTypes: new Set<string>(), meta: new Map<string, Set<string>>() }
    samples.set(sampleId, sample)
    sample.dataTypes.add(String(entry.dataType))
    for (const [key, value] of Object.entries(entry)) {
      if (value === null) continue
      if (fieldIds.includes(key)) {
        const values = sample.values.get(key) ?? []
        if (!values.includes(value as Value)) values.push(value as Value)
        sample.values.set(key, values)
      } else {
        // The value of a meta field is a string, a number, or a boolean.
        const metaValue = value as Value | boolean
        const name = metaKey(String(entry.dataType), key)
        sample.meta.set(name, (sample.meta.get(name) ?? new Set<string>()).add(String(metaValue)))
      }
    }
  }
  return [...samples.values()]
}

function valuesOf(sample: ModelSample, fieldId: string): Value[] {
  return sample.values.get(fieldId) ?? []
}

/** Whether the sample matches the conditions of the fields other than `dataType`, and the condition on the selected patients. */
function matchesFields(sample: ModelSample, view: View, conditions: Conditions): boolean {
  for (const condition of conditions.values) {
    if (condition.values.length === 0 && !condition.noValue) continue
    const own = valuesOf(sample, condition.field)
    if (!own.some((value) => condition.values.includes(value as string)) && !(condition.noValue && own.length === 0)) return false
  }
  for (const { field, min, max } of conditions.ranges) {
    if (min === null && max === null) continue
    if (!valuesOf(sample, field).some((value) => (min === null || value >= min) && (max === null || value <= max))) return false
  }
  return view !== "samples" || conditions.selectedPatients === null || conditions.selectedPatients.includes(sample.patientId)
}

/** The samples that match the conditions. */
export function matching(samples: readonly ModelSample[], view: View, conditions: Conditions): ModelSample[] {
  const { ids, mode } = conditions.dataTypes
  return samples.filter((sample) => {
    if (!matchesFields(sample, view, conditions)) return false
    if (ids.length === 0) return true
    if (mode === "sample") return ids.every((id) => sample.dataTypes.has(id))
    if (!ids.some((id) => sample.dataTypes.has(id))) return false
    if (mode === "any") return true
    // For each selected data type, the patient has a sample that has the data type and that matches the conditions of the other fields.
    return ids.every((id) => samples.some((other) => other.patientId === sample.patientId && other.dataTypes.has(id) && matchesFields(other, view, conditions)))
  })
}

function patientIds(samples: readonly ModelSample[]): string[] {
  return [...new Set(samples.map((sample) => sample.patientId))].sort(byCodePoints)
}

/** The number of rows of the view for the samples: the patients of the samples, or the samples. */
function rowCount(view: View, samples: readonly ModelSample[]): number {
  return view === "patients" ? patientIds(samples).length : samples.length
}

export function expectedCounts(samples: readonly ModelSample[], view: View, conditions: Conditions): Counts {
  const matched = matching(samples, view, conditions)
  return { patients: patientIds(matched).length, samples: matched.length, allPatients: patientIds(samples).length, allSamples: samples.length }
}

function lowerAscii(text: string): string {
  return text.replace(/[A-Z]/g, (letter) => letter.toLowerCase())
}

export function expectedFieldValues(samples: readonly ModelSample[], view: View, conditions: Conditions, fieldId: string, search: ValueSearch): FieldValues {
  const all = [...new Set(samples.flatMap((sample) => valuesOf(sample, fieldId) as string[]))].sort(byCodePoints)
  const found = all.filter((value) => lowerAscii(value).includes(lowerAscii(search.contains)))
  // The number of rows that match if the condition is the only condition of the field.
  const countWith = (condition: Omit<ValueCondition, "field">): number => rowCount(view, matching(samples, view, {
    ...conditions,
    values: [...conditions.values.filter((other) => other.field !== fieldId), { field: fieldId, ...condition }],
  }))
  const counted = (values: readonly string[]) => values.map((value) => ({ value, count: countWith({ values: [value], noValue: false }) }))
  return {
    values: counted(found.slice(0, search.limit)),
    total: found.length,
    selected: counted(conditions.values.filter((condition) => condition.field === fieldId).flatMap((condition) => condition.values)),
    noValue: countWith({ values: [], noValue: true }),
  }
}

export function expectedDataTypeCounts(config: Config, samples: readonly ModelSample[], view: View, conditions: Conditions): Map<string, number> {
  const ids = dataTypeNodes(config.selector.dataType).filter((node) => node.child === undefined).map((node) => node.id)
  const matched = matching(samples, view, conditions)
  return new Map(ids.map((id) => [id, conditions.dataTypes.mode === "any"
    ? rowCount(view, matching(samples, view, { ...conditions, dataTypes: { ids: [id], mode: "any" } }))
    : rowCount(view, matched.filter((sample) => sample.dataTypes.has(id)))]))
}

function byValue(a: Value | boolean, b: Value | boolean): number {
  if (typeof a === "string" && typeof b === "string") return byCodePoints(a, b)
  return Number(a) - Number(b)
}

/** The cell of a column for a row that describes the given samples: one sample, or all samples of one patient. */
function cellOf(config: Config, column: Column, samples: readonly ModelSample[]): Cell {
  if (column.kind === "availability") return samples.some((sample) => sample.dataTypes.has(column.dataType))
  if (column.kind === "meta") {
    return [...new Set(samples.flatMap((sample) => [...(sample.meta.get(metaKey(column.dataType, column.key)) ?? [])]))].sort(byCodePoints)
  }
  if (!config.filter.fields.some((field) => field.id === column.field)) throw new Error("The config file does not have the field.")
  return [...new Set(samples.flatMap((sample) => valuesOf(sample, column.field)))].sort(byValue) as Cell
}

interface ModelRow {
  patientId: string
  /** The empty text for a row of the Patients view. */
  sampleId: string
  /** The samples that the row describes. */
  samples: ModelSample[]
  matchingSamples: number
}

/**
 * The value that a row is sorted by, or `undefined` for a row without a value. For a
 * cell with more than one value, the ascending order uses the smallest value, and the
 * descending order uses the largest value.
 */
function sortValue(config: Config, sort: Sort, row: ModelRow): Value | boolean | undefined {
  if (sort.by.kind === "matchingSamples") return row.matchingSamples
  const cell = cellOf(config, sort.by, row.samples)
  return typeof cell === "boolean" ? cell : cell.at(sort.descending ? -1 : 0)
}

function sorted(config: Config, sort: Sort | null, rows: readonly ModelRow[]): ModelRow[] {
  return [...rows].sort((a, b) => {
    if (sort !== null) {
      const [left, right] = [sortValue(config, sort, a), sortValue(config, sort, b)]
      // In both orders, the rows without a value are last.
      if (left === undefined || right === undefined) {
        if (left !== right) return left === undefined ? 1 : -1
      } else if (byValue(left, right) !== 0) {
        return sort.descending ? byValue(right, left) : byValue(left, right)
      }
    }
    return byCodePoints(a.patientId, b.patientId) || byCodePoints(a.sampleId, b.sampleId)
  })
}

function paged(config: Config, page: Page, rows: readonly ModelRow[]): ModelRow[] {
  return sorted(config, page.sort, rows).slice(page.offset, page.offset + page.limit)
}

export function expectedSampleRows(config: Config, samples: readonly ModelSample[], conditions: Conditions, page: Page): SampleRow[] {
  const rows = matching(samples, "samples", conditions).map((sample): ModelRow => ({ patientId: sample.patientId, sampleId: sample.sampleId, samples: [sample], matchingSamples: 1 }))
  return paged(config, page, rows).map((row) => ({
    patientId: row.patientId,
    sampleId: row.sampleId,
    cells: page.columns.map((column) => cellOf(config, column, row.samples)),
  }))
}

export function expectedPatientRows(config: Config, samples: readonly ModelSample[], conditions: Conditions, page: Page): PatientRow[] {
  const matched = matching(samples, "patients", conditions)
  const rows = patientIds(matched).map((patientId): ModelRow => ({
    patientId,
    sampleId: "",
    // The row describes the patient, so the row has the samples that do not match the conditions too.
    samples: samples.filter((sample) => sample.patientId === patientId),
    matchingSamples: matched.filter((sample) => sample.patientId === patientId).length,
  }))
  return paged(config, page, rows).map((row) => ({
    patientId: row.patientId,
    matchingSamples: row.matchingSamples,
    samples: row.samples.length,
    cells: page.columns.map((column) => cellOf(config, column, row.samples)),
  }))
}

export function expectedMatchingIds(samples: readonly ModelSample[], view: View, conditions: Conditions): string[] {
  const matched = matching(samples, view, conditions)
  if (view === "patients") return patientIds(matched)
  return [...matched].sort((a, b) => byCodePoints(a.patientId, b.patientId) || byCodePoints(a.sampleId, b.sampleId)).map((sample) => sample.sampleId)
}
