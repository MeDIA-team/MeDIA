import * as fc from "fast-check"
import { describe, expect, it } from "vitest"

import { id } from "../data-files/_arbitraries"

import { afterPress, selectionState, withRows, withoutRows } from "./selection"

/** Ids of selected rows and ids of the rows of a checkbox. The two lists share ids, and each list has an id one time. */
function selections(): fc.Arbitrary<{ selected: string[], rows: string[] }> {
  return fc.uniqueArray(id(), { maxLength: 12 }).chain((ids) => fc.record({ selected: fc.shuffledSubarray(ids), rows: fc.shuffledSubarray(ids) }))
}

describe("selectionState", () => {
  it("is on for rows that are all selected, off for rows without a selected row, and mixed for a part", () => {
    const selected = new Set(["P1", "P3"])
    expect(selectionState(selected, ["P1", "P3"])).toBe("on")
    expect(selectionState(selected, ["P3"])).toBe("on")
    expect(selectionState(selected, ["P2", "P4"])).toBe("off")
    expect(selectionState(selected, ["P1", "P2"])).toBe("mixed")
    expect(selectionState(new Set(), ["P1"])).toBe("off")
  })

  it("is off for no row, so that the checkbox of a page without a row is not on", () => {
    expect(selectionState(new Set(["P1"]), [])).toBe("off")
    expect(selectionState(new Set(), [])).toBe("off")
  })
})

describe("withRows", () => {
  it("keeps the selected rows at their places, and adds the other rows in their order", () => {
    expect(withRows(["P3", "P1"], ["P2", "P1", "P0"])).toEqual(["P3", "P1", "P2", "P0"])
    expect(withRows([], ["P2", "P1"])).toEqual(["P2", "P1"])
    expect(withRows(["P1"], [])).toEqual(["P1"])
  })

  it("has a row one time, also if the rows have the row two times", () => {
    expect(withRows(["P1"], ["P2", "P2", "P1"])).toEqual(["P1", "P2"])
  })

  it("has every selected row and every added row, and no other row", async () => {
    await fc.assert(fc.property(selections(), ({ selected, rows }) => {
      const after = withRows(selected, rows)
      expect(new Set(after)).toEqual(new Set([...selected, ...rows]))
      expect(after).toHaveLength(new Set(after).size)
      expect(after.slice(0, selected.length)).toEqual(selected)
    }))
  })
})

describe("withoutRows", () => {
  it("removes the rows, and keeps the order of the other selected rows", () => {
    expect(withoutRows(["P3", "P1", "P2"], ["P1", "P9"])).toEqual(["P3", "P2"])
    expect(withoutRows(["P1"], ["P1"])).toEqual([])
    expect(withoutRows(["P1"], [])).toEqual(["P1"])
  })

  it("has the selected rows that are not removed, in their order", async () => {
    await fc.assert(fc.property(selections(), ({ selected, rows }) => {
      expect(withoutRows(selected, rows)).toEqual(selected.filter((one) => !rows.includes(one)))
    }))
  })
})

describe("afterPress", () => {
  it("selects one row that is not selected, and removes one row that is selected", () => {
    expect(afterPress(["P1"], ["P2"])).toEqual(["P1", "P2"])
    expect(afterPress(["P1", "P2"], ["P1"])).toEqual(["P2"])
  })

  it("selects every row of a page with a part of its rows selected, and removes the rows of a page with every row selected", () => {
    expect(afterPress(["P9", "P2"], ["P1", "P2", "P3"])).toEqual(["P9", "P2", "P1", "P3"])
    expect(afterPress(["P9", "P2", "P1", "P3"], ["P1", "P2", "P3"])).toEqual(["P9"])
  })

  it("changes no row for a page without a row", () => {
    expect(afterPress(["P1"], [])).toEqual(["P1"])
  })

  it("turns the checkbox on, or off from on, and changes no row of another page", async () => {
    await fc.assert(fc.property(selections().filter(({ rows }) => rows.length > 0), ({ selected, rows }) => {
      const before = selectionState(new Set(selected), rows)
      const after = afterPress(selected, rows)
      expect(selectionState(new Set(after), rows)).toBe(before === "on" ? "off" : "on")
      const others = (ids: readonly string[]): string[] => ids.filter((one) => !rows.includes(one))
      expect(others(after)).toEqual(others(selected))
    }))
  })
})
