import * as fc from "fast-check"
import { describe, expect, it } from "vitest"

import { text, validConfig } from "../data-files/_arbitraries"
import type { Config } from "../data-files/config"

import { expectedColumns, metaFieldsOf } from "./_columns"
import { allColumns, checkState, chosenColumns, columnToken, defaultColumns, nodeColumns, pressed, readToken, shownCount, sortAfter, tokensOf, type MetaFields } from "./columns"
import type { Column, Sort, View } from "./conditions"

interface Case {
  config: Config
  metaFields: MetaFields
  view: View
  /** Every column that the data have, counted without the code of the app. */
  all: Column[]
  /** Some of the columns, in the order of the columns of a table. */
  chosen: Column[]
  /** Some of the columns, for example the columns of a checkbox. */
  others: Column[]
}

function cases(): fc.Arbitrary<Case> {
  return validConfig().chain((config) => metaFieldsOf(config).chain((metaFields) => {
    const all = expectedColumns(config, metaFields)
    return fc.record({
      config: fc.constant(config),
      metaFields: fc.constant(metaFields),
      view: fc.constantFrom<View>("patients", "samples"),
      all: fc.constant(all),
      // `subarray` keeps the order of the columns.
      chosen: fc.subarray(all),
      others: fc.subarray(all),
    })
  }))
}

const key = (column: Column): string => JSON.stringify(column)
const keys = (columns: readonly Column[]): string[] => columns.map(key)

describe("the columns of a table", () => {
  it("are every field without dataType and the columns of every data type, each with a text of its own", async () => {
    await fc.assert(fc.property(cases(), ({ config, metaFields, all }) => {
      expect(allColumns(config, metaFields)).toEqual(all)
      expect(new Set(all.map(columnToken)).size).toBe(all.length)
      for (const column of all) expect(readToken(columnToken(column))).toEqual(column)
      // The columns of one kind of the items at the top of the tree are the columns of the kind of all data types.
      for (const kind of ["availability", "meta"] as const) {
        expect(config.selector.dataType.flatMap((node) => nodeColumns(metaFields, node, kind))).toEqual(all.filter((column) => column.kind === kind))
      }
    }), { numRuns: 300 })
  })

  it("are the same columns after the browser stores the columns and the web server reads the stored texts, for an id and a name with any character", async () => {
    await fc.assert(fc.property(cases(), ({ config, metaFields, view, chosen }) => {
      const tokens = tokensOf(config, view, chosen)
      // The browser stores the texts as JSON, and sends them as JSON.
      const sent = JSON.parse(JSON.stringify(tokens)) as string[] | null
      expect(chosenColumns(config, metaFields, view, sent)).toEqual(chosen)
      expect(tokens === null).toBe(JSON.stringify(keys(chosen)) === JSON.stringify(keys(defaultColumns(config, view))))
    }), { numRuns: 300 })
  })

  it("do not depend on the order of the stored texts, on a text two times, or on a text that is not a column of the data", async () => {
    const withOthers = cases().chain((one) => {
      const tokens = one.chosen.map(columnToken)
      const known = new Set(one.all.map(columnToken))
      return fc.record({
        one: fc.constant(one),
        tokens: fc.tuple(fc.shuffledSubarray(tokens, { minLength: tokens.length }), fc.subarray(tokens), fc.array(text().filter((other) => !known.has(other)), { maxLength: 3 }))
          .chain(([shuffled, again, unknown]) => fc.shuffledSubarray([...shuffled, ...again, ...unknown], { minLength: shuffled.length + again.length + unknown.length })),
      })
    })
    await fc.assert(fc.property(withOthers, ({ one: { config, metaFields, view, chosen }, tokens }) => {
      expect(chosenColumns(config, metaFields, view, tokens)).toEqual(chosen)
    }), { numRuns: 300 })
  })
})

describe("a checkbox for columns", () => {
  it("is on with all its columns among the chosen columns, off with none, and mixed with a part", async () => {
    await fc.assert(fc.property(cases(), ({ chosen, others }) => {
      const shown = others.filter((column) => keys(chosen).includes(key(column))).length
      expect(shownCount(chosen, others)).toBe(shown)
      expect(checkState(chosen, others)).toBe(shown === 0 ? "off" : shown === others.length ? "on" : "mixed")
    }), { numRuns: 300 })
  })

  it("removes its columns after a press if all its columns are chosen, and adds its columns after every other press, in the order of the columns of a table", async () => {
    await fc.assert(fc.property(cases(), ({ config, metaFields, all, chosen, others }) => {
      const wasOn = others.length > 0 && others.every((column) => keys(chosen).includes(key(column)))
      const expected = all.filter((column) => (keys(others).includes(key(column)) ? !wasOn : keys(chosen).includes(key(column))))
      const after = pressed(allColumns(config, metaFields), chosen, others)
      expect(after).toEqual(expected)
      if (others.length > 0) expect(checkState(after, others)).toBe(wasOn ? "off" : "on")
      // A second press of a checkbox that was on or off returns to the columns from before.
      if (wasOn || shownCount(chosen, others) === 0) expect(pressed(all, after, others)).toEqual(chosen)
    }), { numRuns: 300 })
  })
})

describe("the sort order after a change of the columns", () => {
  it("stays for a column of the table and for the number of matching samples, and is the default order for another column", async () => {
    const sorted = cases().chain((one) => fc.record({
      one: fc.constant(one),
      sort: fc.option(fc.record({ by: fc.constantFrom(...one.all, { kind: "matchingSamples" as const }), descending: fc.boolean() }), { nil: null }),
    }))
    await fc.assert(fc.property(sorted, ({ one: { chosen }, sort }: { one: Case, sort: Sort | null }) => {
      const stays = sort === null || sort.by.kind === "matchingSamples" || keys(chosen).includes(JSON.stringify(sort.by))
      expect(sortAfter(chosen, sort)).toEqual(stays ? sort : null)
    }), { numRuns: 300 })
  })
})
