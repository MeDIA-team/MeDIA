import * as fc from "fast-check"

import { KEY_FIELD_IDS, dataTypeNodes, type Config, type DataTypeNode, type Field, type FieldType } from "./config"

const KEYS: readonly string[] = KEY_FIELD_IDS

/**
 * The characters that have a meaning in a URL, in JSON, in a TSV file, in the text of a
 * cell, or at the start of a cell that a spreadsheet program reads, and a few letters and digits.
 */
const SEPARATORS = ["%", "&", "=", "+", "-", "@", "\uFF1D", "#", "?", ":", ";", ",", "'", "\"", "\\", "/", "[", "]", "{", "}", ".", " ", "\t", "\n", "\r", "a", "A", "0", "1"]

/**
 * One character of a text. The unit `binary` takes a character from all of Unicode, so a
 * text of only this unit almost never has a character of `SEPARATORS`.
 */
const CHARACTER = fc.oneof(fc.string({ unit: "binary", minLength: 1, maxLength: 1 }), fc.constantFrom(...SEPARATORS))

/** Text that a data parser writes: any characters, with separators, tab characters, newline characters, and Japanese text. */
export function text(): fc.Arbitrary<string> {
  return fc.string({ unit: CHARACTER, maxLength: 12 })
}

/** An id of the config file, or an id of a patient or a sample: text that is not empty. */
export function id(): fc.Arbitrary<string> {
  return fc.string({ unit: CHARACTER, minLength: 1, maxLength: 8 })
}

/** A config file that follows every rule. The config file has one data type or more. */
export function validConfig(): fc.Arbitrary<Config> {
  const fieldType = fc.constantFrom<FieldType>("string", "integer", "date")
  // The ids of two groups, of the data types, and of the fields. No two ids are the same.
  const ids = fc.uniqueArray(id().filter((value) => !KEYS.includes(value)), { minLength: 3, maxLength: 13 })
  return ids.chain(([first = "", second = "", ...rest]) => fc.integer({ min: 1, max: Math.min(rest.length, 6) }).chain((dataTypes) => {
    const fields = fc.tuple(...rest.slice(dataTypes).map((fieldId) => fc.record({ id: fc.constant(fieldId), label: text(), type: fieldType })))
    // Each data type is outside a group, or in one of the two groups.
    const tree = fc.tuple(...rest.slice(0, dataTypes).map((leaf) => fc.tuple(fc.constant(leaf), fc.constantFrom(0, 1, 2), text()))).map((leaves): DataTypeNode[] => {
      const inGroup = (group: number) => leaves.filter(([, at]) => at === group).map(([leaf, , label]) => ({ id: leaf, label }))
      return [{ id: first, label: first, child: inGroup(1) }, ...inGroup(0), { id: second, label: second, child: inGroup(2) }]
    })
    return fc.tuple(fields, fc.shuffledSubarray(KEYS, { minLength: 3 }), tree, text()).map(([others, keys, dataType, label]): Config => ({
      filter: { fields: [...keys.map((key): Field => ({ id: key, label: key, type: "string" })), ...others] },
      selector: { dataAvailabilityLabel: label, dataType },
    }))
  }))
}

/** A date of the calendar in the form `YYYY-MM-DD`. */
export function date(): fc.Arbitrary<string> {
  return fc.date({ min: new Date("0001-01-01T00:00:00Z"), max: new Date("9999-12-31T00:00:00Z"), noInvalidDate: true })
    .map((value) => value.toISOString().slice(0, 10))
}

const ABSENT = Symbol("absent")

/** The fields and the meta fields of a valid data entry, without `patientId`, `sampleId`, and `dataType`. */
function entryValues(config: Config): fc.Arbitrary<[string, unknown][]> {
  const valueOf: Record<FieldType, fc.Arbitrary<unknown>> = { string: text(), integer: fc.maxSafeInteger(), date: date() }
  const fields = config.filter.fields.filter((field) => !KEYS.includes(field.id))
  const fieldIds = new Set(config.filter.fields.map((field) => field.id))
  const known = fc.tuple(...fields.map((field) => fc.oneof(fc.constant(ABSENT), fc.constant(null), valueOf[field.type])))
  const meta = fc.uniqueArray(
    fc.tuple(text().filter((key) => !fieldIds.has(key) && !KEYS.includes(key)), fc.oneof(text(), fc.double({ noNaN: true, min: Number.MIN_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER }), fc.boolean(), fc.constant(null))),
    { maxLength: 4, selector: ([key]) => key },
  )
  return fc.tuple(known, meta).map(([values, metaFields]) => [
    ...fields.map((field, index): [string, unknown] => [field.id, values[index]]).filter(([, value]) => value !== ABSENT),
    ...metaFields,
  ])
}

export interface DataSet {
  entries: Record<string, unknown>[]
  /** The number of different samples that the entries have. */
  samples: number
  /** The number of different patients that the entries have. */
  patients: number
}

/** Valid data entries of a few patients. Each sample belongs to one patient. */
export function dataSet(config: Config): fc.Arbitrary<DataSet> {
  const dataTypes = dataTypeNodes(config.selector.dataType).filter((node) => node.child === undefined).map((node) => node.id)
  return fc.tuple(fc.uniqueArray(id(), { minLength: 1, maxLength: 4 }), fc.uniqueArray(id(), { minLength: 1, maxLength: 8 })).chain(([patientIds, sampleIds]) =>
    fc.tuple(
      // The patient of each sample.
      fc.tuple(...sampleIds.map(() => fc.nat(patientIds.length - 1))),
      fc.array(fc.tuple(fc.nat(sampleIds.length - 1), fc.constantFrom(...dataTypes), entryValues(config), fc.nat(3)), { maxLength: 20 }),
    ).map(([patientOf, rows]): DataSet => {
      const usedSamples = new Set(rows.map(([sample]) => sample))
      return {
        entries: rows.map(([sample, dataType, values, place]) => {
          const keys: [string, unknown][] = [["patientId", patientIds[patientOf[sample] ?? 0]], ["sampleId", sampleIds[sample]], ["dataType", dataType]]
          // The required keys are at a different place in each line.
          return Object.fromEntries([...values.slice(0, place), ...keys, ...values.slice(place)])
        }),
        samples: usedSamples.size,
        patients: new Set([...usedSamples].map((sample) => patientOf[sample])).size,
      }
    }))
}
