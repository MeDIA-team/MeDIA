import * as fc from "fast-check"
import { describe, expect, it } from "vitest"

import { date, text, validConfig } from "../data-files/_arbitraries"
import type { Config } from "../data-files/config"
import { byCodePoints } from "../database/_expected"

import { expectedColumns, leaves, metaFieldsOf } from "./_columns"
import type { MetaFields } from "./columns"
import type { Column, DataTypeMode, RangeCondition, SortKey, ValueCondition, View } from "./conditions"
import {
  PAGE_SIZES,
  hrefOf,
  matchingIdsHref,
  needsSelectedPatients,
  readState,
  valueFields,
  withDataType,
  withMode,
  withRange,
  withSelectedPatients,
  withValue,
  withoutCondition,
  withoutConditions,
  type TableState,
  type UrlState,
} from "./state"

function table(view: View, columns: readonly Column[]): fc.Arbitrary<TableState> {
  const keys: SortKey[] = view === "patients" ? [...columns, { kind: "matchingSamples" }] : [...columns]
  return fc.record({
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
  const columns = expectedColumns(config, metaFields)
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

  it("tells the browser to send the ids of the selected patients exactly for a request whose conditions use the ids", async () => {
    await fc.assert(fc.property(cases(), ({ state, view }) => {
      // The browser reads the URL without the config file, and the web server reads the state with the config file.
      expect(needsSelectedPatients(view, queryOf(hrefOf(view, state)))).toBe(view === "samples" && state.selectedPatients)
    }), { numRuns: 300 })
  })

  it("has the same conditions in the address of the ids of the matching rows, and the default tables", async () => {
    await fc.assert(fc.property(cases(), ({ config, metaFields, state, view }) => {
      const href = matchingIdsHref(view, state)
      expect(new URL(href, "http://localhost").pathname).toBe(`/matching-ids/${view}`)
      const { values, ranges, dataTypes, selectedPatients } = state
      const table = { sort: null, page: 1, pageSize: 30 }
      expect(readState(config, metaFields, queryOf(href))).toEqual({ ok: true, state: { values, ranges, dataTypes, selectedPatients, patients: table, samples: table } })
    }), { numRuns: 300 })
  })
})

/** One change of the conditions of a state. */
type Change =
  | { kind: "value", field: string, value: string | null, selected: boolean }
  | { kind: "range", field: string, min: number | string | null, max: number | string | null }
  | { kind: "dataType", id: string, selected: boolean }
  | { kind: "mode", mode: DataTypeMode }
  | { kind: "without", field: string }
  | { kind: "withoutAll" }
  | { kind: "selectedPatients", active: boolean }

/** A change for the config file. A value and a data type are often a part of the conditions of the state, so that the change removes a part. */
function change(config: Config, state: UrlState): fc.Arbitrary<Change> {
  const rangeFields = config.filter.fields.filter((field) => field.type !== "string")
  const used = state.values.flatMap((condition) => condition.values)
  const value = fc.oneof(fc.constant(null), text(), ...(used.length > 0 ? [fc.constantFrom(...used)] : []))
  const limit = (type: string): fc.Arbitrary<number | string | null> => fc.option<number | string>(type === "integer" ? fc.maxSafeInteger() : date(), { nil: null })
  return fc.oneof(
    fc.record({ kind: fc.constant("value" as const), field: fc.constantFrom(...valueFields(config).map((field) => field.id)), value, selected: fc.boolean() }),
    ...(rangeFields.length > 0
      ? [fc.constantFrom(...rangeFields).chain((field) => fc.record({ kind: fc.constant("range" as const), field: fc.constant(field.id), min: limit(field.type), max: limit(field.type) }))]
      : []),
    fc.record({ kind: fc.constant("dataType" as const), id: fc.constantFrom(...leaves(config)), selected: fc.boolean() }),
    fc.record({ kind: fc.constant("mode" as const), mode: fc.constantFrom<DataTypeMode>("sample", "patient", "any") }),
    fc.record({ kind: fc.constant("without" as const), field: fc.constantFrom(...config.filter.fields.map((field) => field.id)) }),
    fc.constant<Change>({ kind: "withoutAll" }),
    fc.record({ kind: fc.constant("selectedPatients" as const), active: fc.boolean() }),
  )
}

function changed(config: Config, state: UrlState, one: Change): UrlState {
  switch (one.kind) {
    case "value":
      return withValue(config, state, one.field, one.value, one.selected)
    case "range":
      return withRange(config, state, one.field, one.min, one.max)
    case "dataType":
      return withDataType(config, state, one.id, one.selected)
    case "mode":
      return withMode(state, one.mode)
    case "without":
      return withoutCondition(state, one.field)
    case "withoutAll":
      return withoutConditions(state)
    case "selectedPatients":
      return withSelectedPatients(state, one.active)
  }
}

/**
 * The conditions of a state as a set of parts: one part for each value, for "no value",
 * for each limit, and for each data type. The first two items of a part are the kind
 * and the field.
 */
function parts(state: UrlState): Set<string> {
  return new Set([
    ...state.values.flatMap((condition) => [
      ...condition.values.map((value) => JSON.stringify(["value", condition.field, value])),
      ...(condition.noValue ? [JSON.stringify(["noValue", condition.field])] : []),
    ]),
    ...state.ranges.flatMap((range) => [
      ...(range.min === null ? [] : [JSON.stringify(["min", range.field, range.min])]),
      ...(range.max === null ? [] : [JSON.stringify(["max", range.field, range.max])]),
    ]),
    ...state.dataTypes.ids.map((id) => JSON.stringify(["dataType", "dataType", id])),
  ])
}

/** The parts that the state must have after the change, from the parts before the change. */
function expectedParts(before: ReadonlySet<string>, one: Change): Set<string> {
  const kept = (keep: (kind: string, field: string) => boolean): Set<string> => new Set([...before].filter((part) => {
    const [kind, field] = JSON.parse(part) as [string, string]
    return keep(kind, field)
  }))
  const put = (set: Set<string>, part: unknown[], present: boolean): Set<string> => {
    if (present) set.add(JSON.stringify(part))
    else set.delete(JSON.stringify(part))
    return set
  }
  switch (one.kind) {
    case "value":
      return put(new Set(before), one.value === null ? ["noValue", one.field] : ["value", one.field, one.value], one.selected)
    case "range": {
      const others = kept((kind, field) => !((kind === "min" || kind === "max") && field === one.field))
      return put(put(others, ["min", one.field, one.min], one.min !== null), ["max", one.field, one.max], one.max !== null)
    }
    case "dataType":
      return put(new Set(before), ["dataType", "dataType", one.id], one.selected)
    case "mode":
      return new Set(before)
    case "without":
      return kept((_, field) => field !== one.field)
    case "withoutAll":
      return new Set()
    case "selectedPatients":
      return new Set(before)
  }
}

describe("a change of the conditions", () => {
  const changes = cases().chain((one) => fc.record({ one: fc.constant(one), change: change(one.config, one.state) }))

  it("gives a state in the form that the app reads from a URL, so that one state has one URL", async () => {
    await fc.assert(fc.property(changes, ({ one: { config, metaFields, state, view }, change }) => {
      const after = changed(config, state, change)
      expect(readState(config, metaFields, queryOf(hrefOf(view, after)))).toEqual({ ok: true, state: after })
    }), { numRuns: 500 })
  })

  it("changes only the part of the conditions of the change, and starts at the first page each table that has other rows", async () => {
    await fc.assert(fc.property(changes, ({ one: { config, state }, change }) => {
      const after = changed(config, state, change)
      expect(parts(after)).toEqual(expectedParts(parts(state), change))
      expect(after.dataTypes.mode).toBe(change.kind === "mode" ? change.mode : state.dataTypes.mode)
      // Only the change of the condition itself and the removal of every condition change the condition on the selected patients.
      expect(after.selectedPatients).toBe(change.kind === "selectedPatients" ? change.active : change.kind === "withoutAll" ? false : state.selectedPatients)
      // The Patients view does not have the condition on the selected patients, so its table keeps its page.
      expect(after.patients).toEqual(change.kind === "selectedPatients" ? state.patients : { ...state.patients, page: 1 })
      expect(after.samples).toEqual({ ...state.samples, page: 1 })
    }), { numRuns: 500 })
  })
})
