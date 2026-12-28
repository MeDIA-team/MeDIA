import * as fc from "fast-check"

import { date, id, text, validConfig } from "../data-files/_arbitraries"
import { KEY_FIELD_IDS, dataTypeNodes, type Config, type Field } from "../data-files/config"

import type { Column, Conditions, DataTypeMode, RangeCondition, Sort, SortKey, ValueCondition } from "./conditions"
import type { ValueSearch } from "./counts.server"

const KEYS: readonly string[] = KEY_FIELD_IDS
const ABSENT = Symbol("absent")

/**
 * A short text of a few characters, so that two texts often have a common part, or
 * differ only in the case of a letter. The characters include a letter with an accent, a
 * full-width letter, a character outside the Basic Multilingual Plane, and the three
 * characters that a cell of the TSV export cannot have.
 */
function word(): fc.Arbitrary<string> {
  return fc.string({ unit: fc.constantFrom("a", "A", "b", "B", "\u00E9", "\u00C9", "\u3042", "\uFF21", "\u{20BB7}", "1", "\t", "\n", "\r"), maxLength: 4 })
}

function valueOf(field: Field): fc.Arbitrary<string | number> {
  if (field.type === "string") return fc.oneof(text(), word())
  if (field.type === "integer") return fc.oneof(fc.integer({ min: -3, max: 3 }), fc.maxSafeInteger())
  return date()
}

/** One request to each function of the search. */
export interface Search {
  conditions: Conditions
  /** A `string` field, without `dataType`. */
  fieldId: string
  valueSearch: ValueSearch
  columns: Column[]
  /** The sort order for the Samples view. */
  sampleSort: Sort | null
  /** The sort order for the Patients view. */
  patientSort: Sort | null
  limit: number
  offset: number
  /** The ids of the selected rows of each view, for the export of only the selected rows. */
  selectedRows: { patients: string[], samples: string[] }
}

export interface World {
  config: Config
  entries: Record<string, unknown>[]
  searches: Search[]
}

/** The values that the data entries of a world take. Every data entry takes its values from these few values, so that samples share values. */
interface Pools {
  patientIds: string[]
  sampleIds: string[]
  /** By the `id` of the field, without `patientId`, `sampleId`, and `dataType`. */
  values: Map<string, (string | number)[]>
  metaKeys: string[]
  dataTypes: string[]
  /** An `id` that is not the `id` of a data type: the `id` of a group of data types. */
  noDataType: string
}

function pools(config: Config): fc.Arbitrary<Pools> {
  const fields = config.filter.fields.filter((field) => !KEYS.includes(field.id))
  const fieldIds = new Set(config.filter.fields.map((field) => field.id))
  const someId = fc.oneof(id(), word().filter((value) => value !== ""))
  return fc.tuple(
    fc.uniqueArray(someId, { minLength: 1, maxLength: 4, size: "max" }),
    fc.uniqueArray(someId, { minLength: 1, maxLength: 8, size: "max" }),
    fc.tuple(...fields.map((field) => fc.uniqueArray(valueOf(field), { minLength: 1, maxLength: 3 }))),
    fc.uniqueArray(fc.oneof(text(), word()).filter((key) => !fieldIds.has(key)), { minLength: 1, maxLength: 3 }),
  ).map(([patientIds, sampleIds, values, metaKeys]): Pools => ({
    patientIds,
    sampleIds,
    values: new Map(fields.map((field, index) => [field.id, values[index] ?? []])),
    metaKeys,
    dataTypes: dataTypeNodes(config.selector.dataType).filter((node) => node.child === undefined).map((node) => node.id),
    noDataType: config.selector.dataType[0]?.id ?? "",
  }))
}

/** Valid data entries of a few patients. Each sample belongs to one patient. */
function entries(config: Config, pool: Pools): fc.Arbitrary<Record<string, unknown>[]> {
  const fields = config.filter.fields.filter((field) => !KEYS.includes(field.id))
  const metaValue = fc.oneof(fc.constantFrom<string | number | boolean | null>("10", "9", null), text(), fc.integer({ min: 0, max: 12 }), fc.boolean())
  return fc.tuple(
    // The patient of each sample.
    fc.tuple(...pool.sampleIds.map(() => fc.nat(pool.patientIds.length - 1))),
    fc.array(fc.tuple(
      fc.nat(pool.sampleIds.length - 1),
      fc.constantFrom(...pool.dataTypes),
      fc.tuple(...fields.map((field) => fc.oneof(fc.constant(ABSENT), fc.constant(null), fc.constantFrom(...(pool.values.get(field.id) ?? []))))),
      fc.tuple(...pool.metaKeys.map(() => fc.oneof(fc.constant(ABSENT), metaValue))),
    ), { maxLength: 30, size: "max" }),
  ).map(([patientOf, rows]) => rows.map(([sample, dataType, values, metaValues]) => {
    const pairs: [string, unknown][] = [
      ["patientId", pool.patientIds[patientOf[sample] ?? 0]],
      ["sampleId", pool.sampleIds[sample]],
      ["dataType", dataType],
      ...fields.map((field, index): [string, unknown] => [field.id, values[index]]),
      ...pool.metaKeys.map((key, index): [string, unknown] => [key, metaValues[index]]),
    ]
    return Object.fromEntries(pairs.filter(([, value]) => value !== ABSENT))
  }))
}

/**
 * A condition of one field, or `null`. A request has a condition for only a few of the
 * fields, so that some samples match all conditions of the request.
 */
function sometimes<T>(condition: fc.Arbitrary<T>): fc.Arbitrary<T | null> {
  return fc.oneof({ weight: 3, arbitrary: fc.constant(null) }, { weight: 1, arbitrary: condition })
}

/** A part of one of the texts, with the letters in the same case, in uppercase, or in lowercase. */
function partOf(texts: readonly string[]): fc.Arbitrary<string> {
  const change = fc.constantFrom<(part: string) => string>((part) => part, (part) => part.toUpperCase(), (part) => part.toLowerCase())
  return fc.tuple(fc.constantFrom(...texts), fc.nat(4), fc.nat(4), change)
    .map(([value, from, length, changed]) => changed(Array.from(value).slice(from, from + length).join("")))
}

function search(config: Config, pool: Pools): fc.Arbitrary<Search> {
  const stringFields = config.filter.fields.filter((field) => field.type === "string" && field.id !== "dataType")
  const rangeFields = config.filter.fields.filter((field) => field.type !== "string")
  const textsOf = (fieldId: string): string[] => (fieldId === "patientId" ? pool.patientIds : fieldId === "sampleId" ? pool.sampleIds : pool.values.get(fieldId) as string[])

  const valueCondition = (field: Field): fc.Arbitrary<ValueCondition | null> => sometimes(fc.record({
    field: fc.constant(field.id),
    // The values of the data entries, and sometimes a value that no data entry has.
    values: fc.tuple(fc.subarray(textsOf(field.id)), fc.oneof({ weight: 4, arbitrary: fc.constant<string[]>([]) }, { weight: 1, arbitrary: fc.tuple(text()) }))
      .map(([known, other]) => [...known, ...other]),
    noValue: fc.boolean(),
  }))

  const limitOf = (field: Field): fc.Arbitrary<number | string | null> => {
    const own = pool.values.get(field.id) ?? []
    const near = field.type === "integer"
      ? fc.tuple(fc.constantFrom(...own as number[]), fc.constantFrom(-1, 0, 1)).map(([value, step]) => value + step).filter((value) => Number.isSafeInteger(value))
      : fc.constantFrom(...own)
    return fc.option(fc.oneof({ weight: 4, arbitrary: near }, { weight: 1, arbitrary: valueOf(field) }), { nil: null, freq: 2 })
  }
  const rangeCondition = (field: Field): fc.Arbitrary<RangeCondition | null> => sometimes(fc.tuple(limitOf(field), limitOf(field), fc.boolean()).map(([a, b, inOrder]) => {
    // Most ranges have the lower limit first, and some ranges are empty because the lower limit is larger.
    const [min, max] = inOrder && a !== null && b !== null && a > b ? [b, a] : [a, b]
    return { field: field.id, min, max }
  }))

  const dataTypes = fc.record({
    ids: fc.tuple(fc.subarray(pool.dataTypes), fc.oneof({ weight: 8, arbitrary: fc.constant<string[]>([]) }, { weight: 1, arbitrary: fc.constant([pool.noDataType]) })).map(([known, other]) => [...known, ...other]),
    mode: fc.constantFrom<DataTypeMode>("sample", "patient", "any"),
  })

  const column: fc.Arbitrary<Column> = fc.oneof(
    fc.constantFrom(...config.filter.fields).map((field): Column => ({ kind: "field", field: field.id })),
    fc.constantFrom(...pool.dataTypes, pool.noDataType).map((dataType): Column => ({ kind: "availability", dataType })),
    fc.tuple(fc.constantFrom(...pool.dataTypes), fc.oneof(fc.constantFrom(...pool.metaKeys), text())).map(([dataType, key]): Column => ({ kind: "meta", dataType, key })),
  )
  const sort = (by: fc.Arbitrary<SortKey>): fc.Arbitrary<Sort | null> => fc.option(fc.record({ by, descending: fc.boolean() }), { nil: null })

  // Some of the ids, sometimes each id two times, and sometimes an id that no row has.
  const selectedIds = (ids: readonly string[]): fc.Arbitrary<string[]> => fc.tuple(fc.subarray([...ids, ""]), fc.boolean())
    .map(([picked, twice]) => (twice ? [...picked, ...picked] : picked))

  // A field other than `patientId` and `sampleId` can have samples without a value, so the request is more often for such a field.
  const valueField = fc.oneof(...stringFields.map((field) => ({ weight: KEYS.includes(field.id) ? 1 : 4, arbitrary: fc.constant(field) })))
  return valueField.chain((valueField) => fc.record({
    conditions: fc.record({
      values: fc.tuple(...stringFields.map(valueCondition)).map((conditions) => conditions.filter((condition) => condition !== null)),
      ranges: fc.tuple(...rangeFields.map(rangeCondition)).map((conditions) => conditions.filter((condition) => condition !== null)),
      dataTypes,
      selectedPatients: fc.option(fc.subarray([...pool.patientIds, ""]), { nil: null, freq: 2 }),
    }),
    fieldId: fc.constant(valueField.id),
    valueSearch: fc.record({
      contains: fc.oneof(fc.constant(""), partOf(textsOf(valueField.id)), text()),
      limit: fc.nat(5),
    }),
    columns: fc.array(column, { maxLength: 5 }),
    sampleSort: sort(column),
    patientSort: sort(fc.oneof({ weight: 4, arbitrary: column }, { weight: 1, arbitrary: fc.constant<SortKey>({ kind: "matchingSamples" }) })),
    limit: fc.nat(6),
    offset: fc.nat(6),
    selectedRows: fc.record({ patients: selectedIds(pool.patientIds), samples: selectedIds(pool.sampleIds) }),
  }))
}

/** A config file, data entries that share values, and requests that use the values of the data entries. */
export function world(): fc.Arbitrary<World> {
  return validConfig().chain((config) => pools(config).chain((pool) => fc.record({
    config: fc.constant(config),
    entries: entries(config, pool),
    searches: fc.array(search(config, pool), { minLength: 1, maxLength: 6 }),
  })))
}
