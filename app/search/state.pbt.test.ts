import * as fc from "fast-check"
import { describe, expect, it } from "vitest"

import { date, text, validConfig } from "../data-files/_arbitraries"
import { dataTypeNodes, type Config } from "../data-files/config"

import type { Column, DataTypeMode, RangeCondition, SortKey, ValueCondition, View } from "./conditions"
import { PAGE_SIZES, columnFields, hrefOf, readState, type MetaFields, type TableState, type UrlState } from "./state"

function leaves(config: Config): string[] {
  return dataTypeNodes(config.selector.dataType).filter((node) => node.child === undefined).map((node) => node.id)
}

/** Meta fields of some of the data types. The names can be the same as an `id` of the config file. */
function metaFieldsOf(config: Config): fc.Arbitrary<MetaFields> {
  return fc.tuple(...leaves(config).map((dataType) => fc.uniqueArray(fc.oneof(text(), fc.constantFrom(...leaves(config))), { maxLength: 3 }).map((keys) => ({ dataType, keys }))))
    .map((all) => all.filter((item) => item.keys.length > 0))
}

/** Every column that the data have, in the order of the columns of a table. */
function allColumns(config: Config, metaFields: MetaFields): Column[] {
  return [
    ...columnFields(config).map((field): Column => ({ kind: "field", field: field.id })),
    ...leaves(config).flatMap((dataType): Column[] => [
      { kind: "availability", dataType },
      ...(metaFields.find((item) => item.dataType === dataType)?.keys ?? []).map((key): Column => ({ kind: "meta", dataType, key })),
    ]),
  ]
}

function byCodePoints(a: string, b: string): number {
  return Buffer.compare(Buffer.from(a), Buffer.from(b))
}

function table(view: View, columns: readonly Column[]): fc.Arbitrary<TableState> {
  const keys: SortKey[] = view === "patients" ? [...columns, { kind: "matchingSamples" }] : [...columns]
  return fc.record({
    // `subarray` keeps the order of the columns.
    columns: fc.option(fc.subarray([...columns]), { nil: null }),
    sort: fc.option(fc.record({ by: fc.constantFrom(...keys), descending: fc.boolean() }), { nil: null }),
    page: fc.oneof(fc.constant(1), fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER })),
    pageSize: fc.constantFrom(...PAGE_SIZES),
  })
}

/** A state in the form that `readState` returns, for the config file and the meta fields. */
function urlState(config: Config, metaFields: MetaFields): fc.Arbitrary<UrlState> {
  const stringFields = config.filter.fields.filter((field) => field.type === "string" && field.id !== "dataType")
  const rangeFields = config.filter.fields.filter((field) => field.type !== "string")
  const sometimes = <T>(condition: fc.Arbitrary<T>): fc.Arbitrary<T | null> => fc.option(condition, { nil: null })
  const limit = (type: string): fc.Arbitrary<number | string | null> => {
    const value: fc.Arbitrary<number | string> = type === "integer" ? fc.maxSafeInteger() : date()
    return fc.option(value, { nil: null })
  }
  const columns = allColumns(config, metaFields)
  return fc.record({
    values: fc.tuple(...stringFields.map((field) => sometimes(fc.record({
      field: fc.constant(field.id),
      values: fc.uniqueArray(text(), { maxLength: 4 }).map((values) => values.sort(byCodePoints)),
      noValue: fc.boolean(),
    }).filter((condition: ValueCondition) => condition.values.length > 0 || condition.noValue))))
      .map((conditions) => conditions.filter((condition) => condition !== null)),
    ranges: fc.tuple(...rangeFields.map((field) => sometimes(fc.record({ field: fc.constant(field.id), min: limit(field.type), max: limit(field.type) })
      .filter((range: RangeCondition) => range.min !== null || range.max !== null))))
      .map((ranges) => ranges.filter((range) => range !== null)),
    dataTypes: fc.record({ ids: fc.subarray(leaves(config)), mode: fc.constantFrom<DataTypeMode>("sample", "patient", "any") }),
    selectedPatients: fc.boolean(),
    patients: table("patients", columns),
    samples: table("samples", columns),
  })
}

interface Case {
  config: Config
  metaFields: MetaFields
  state: UrlState
  view: View
}

function cases(): fc.Arbitrary<Case> {
  return validConfig().chain((config) => metaFieldsOf(config).chain((metaFields) => fc.record({
    config: fc.constant(config),
    metaFields: fc.constant(metaFields),
    state: urlState(config, metaFields),
    view: fc.constantFrom<View>("patients", "samples"),
  })))
}

function queryOf(href: string): URLSearchParams {
  return new URL(href, "http://localhost").searchParams
}

describe("the state in a URL", () => {
  it("is the same state after the app writes the state into a URL and reads the URL, for an id and a value with any character", async () => {
    await fc.assert(fc.property(cases(), ({ config, metaFields, state, view }) => {
      expect(readState(config, metaFields, queryOf(hrefOf(view, state)))).toEqual({ ok: true, state })
    }), { numRuns: 300 })
  })

  it("does not depend on the order of the names in the query", async () => {
    await fc.assert(fc.property(cases().chain((one) => {
      const pairs = [...queryOf(hrefOf(one.view, one.state))]
      return fc.record({ one: fc.constant(one), shuffled: fc.shuffledSubarray(pairs, { minLength: pairs.length }) })
    }), ({ one: { config, metaFields, state }, shuffled }) => {
      expect(readState(config, metaFields, new URLSearchParams(shuffled))).toEqual({ ok: true, state })
    }), { numRuns: 300 })
  })

  it("has a path that is the view, and a query only for a part that is not the default", async () => {
    await fc.assert(fc.property(cases(), ({ state, view }) => {
      const href = hrefOf(view, state)
      expect(href.startsWith(`/${view}`)).toBe(true)
      expect(href.endsWith("?")).toBe(false)
      // The two views have the same query, so a link to the other view changes only the path.
      expect(queryOf(href).toString()).toBe(queryOf(hrefOf(view === "patients" ? "samples" : "patients", state)).toString())
    }))
  })
})
