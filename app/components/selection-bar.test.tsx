import { describe, expect, it } from "vitest"

import type { View } from "~/search/conditions"

import { hrefOfLink, linksIn, render, textOf } from "./_render"
import { SelectionBar, problemText, selectAllText, selectedCountText, type SelectionProblem } from "./selection-bar"

interface Shown {
  view?: View
  count?: number
  matching?: number
  selectingAll?: boolean
  canUndo?: boolean
  problem?: SelectionProblem | null
  samplesHref?: string | null
}

/** The text of the button that exports the selected rows, in the tests. */
const EXPORT = "Export the selected rows"

function bar({ view = "patients", count = 0, matching = 83, selectingAll = false, canUndo = false, problem = null, samplesHref = null }: Shown = {}): string {
  const nothing = (): void => undefined
  return render(<SelectionBar view={view} count={count} matching={matching} selectingAll={selectingAll} canUndo={canUndo} problem={problem} samplesHref={samplesHref} exportSelected={<button type="submit">{EXPORT}</button>} onSelectAll={nothing} onClear={nothing} onUndo={nothing} />)
}

/** The buttons of the HTML: the text, and whether a person can press the button. */
function buttonsIn(html: string): { text: string, enabled: boolean }[] {
  return [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)].map(([, attributes = "", content = ""]) => ({ text: textOf(content), enabled: !attributes.includes(" disabled=\"\"") }))
}

describe("selectedCountText", () => {
  it("has the number of selected rows with the kind of row of the view, in the singular for one row", () => {
    expect(selectedCountText("patients", 0)).toBe("0 patients selected")
    expect(selectedCountText("patients", 1)).toBe("1 patient selected")
    expect(selectedCountText("patients", 2)).toBe("2 patients selected")
    expect(selectedCountText("samples", 1)).toBe("1 sample selected")
    expect(selectedCountText("samples", 12345)).toBe("12,345 samples selected")
  })
})

describe("selectAllText", () => {
  it("has the number of matching rows, so that a person sees how many rows the button stands for", () => {
    expect(selectAllText(83)).toBe("Select all 83")
    expect(selectAllText(1)).toBe("Select all 1")
    expect(selectAllText(599985)).toBe("Select all 599,985")
  })
})

describe("problemText", () => {
  it("tells that the selection did not change, and why", () => {
    expect(problemText("patients", "refused")).toBe("The browser did not store the selection, so the selection did not change. The selection can be too large for the storage of the browser.")
    expect(problemText("patients", "failed")).toBe("The web server did not return the matching patients, so the selection did not change. Open the page again.")
    expect(problemText("samples", "failed")).toBe("The web server did not return the matching samples, so the selection did not change. Open the page again.")
  })
})

describe("SelectionBar", () => {
  it("shows the number of selected rows, and only the button that selects all rows, for no selected row", () => {
    const html = bar({ samplesHref: "/samples?selected=1" })
    expect(textOf(html)).toBe("0 patients selected Select all 83")
    expect(buttonsIn(html)).toEqual([{ text: "Select all 83", enabled: true }])
    expect(linksIn(html)).toEqual([])
    expect(html).not.toContain("role=\"alert\"")
  })

  it("has the button that removes every selected row, and the button that exports the selected rows, only for a selected row", () => {
    expect(buttonsIn(bar({ count: 1 }))).toEqual([{ text: "Select all 83", enabled: true }, { text: "Clear the selection", enabled: true }, { text: EXPORT, enabled: true }])
    expect(textOf(bar({ view: "samples", count: 1 }))).toBe(`1 sample selected Select all 83 Clear the selection ${EXPORT}`)
    expect(bar({ count: 0, canUndo: true, samplesHref: "/samples?selected=1" })).not.toContain(EXPORT)
  })

  it("has the button that exports the selected rows before the link to the samples of the selected patients", () => {
    expect(textOf(bar({ count: 2, samplesHref: "/samples?selected=1" }))).toBe(`2 patients selected Select all 83 Clear the selection ${EXPORT} Samples of the selected patients →`)
  })

  it("has the light color of the view only for a selected row", () => {
    const tinted = (html: string): boolean => (/^<div[^>]*>/.exec(html)?.[0] ?? "").includes("bg-view-tint")
    expect(tinted(bar({ count: 1 }))).toBe(true)
    expect(tinted(bar({ count: 0 }))).toBe(false)
  })

  it("offers to undo only after a change of many rows, also after the change removed every selected row", () => {
    expect(buttonsIn(bar({ count: 0, canUndo: true })).map((button) => button.text)).toEqual(["Select all 83", "Undo"])
    expect(buttonsIn(bar({ count: 5, canUndo: true })).map((button) => button.text)).toEqual(["Select all 83", "Clear the selection", "Undo", EXPORT])
    expect(buttonsIn(bar({ count: 5 })).map((button) => button.text)).not.toContain("Undo")
  })

  it("links to the samples of the selected patients only with a selected patient, and only with an address", () => {
    const html = bar({ count: 2, samplesHref: "/samples?v.sex=male&selected=1" })
    expect(hrefOfLink(html, "Samples of the selected patients →")).toBe("/samples?v.sex=male&selected=1")
    expect(linksIn(bar({ count: 0, samplesHref: "/samples?selected=1" }))).toEqual([])
    expect(linksIn(bar({ view: "samples", count: 2, samplesHref: null }))).toEqual([])
  })

  it("does not offer to select all rows again while the view waits for the matching rows", () => {
    const html = bar({ count: 1, selectingAll: true })
    expect(buttonsIn(html)).toEqual([{ text: "Select all 83", enabled: false }, { text: "Clear the selection", enabled: true }, { text: EXPORT, enabled: true }])
    expect(html).toContain("aria-busy=\"true\"")
    expect(bar({ count: 1 })).not.toContain("aria-busy")
  })

  it("has the number of matching rows of the view in the button that selects all rows, and not the number of selected rows", () => {
    expect(buttonsIn(bar({ count: 5, matching: 1234 }))[0]).toEqual({ text: "Select all 1,234", enabled: true })
    expect(buttonsIn(bar({ view: "samples", count: 1234, matching: 5 }))[0]).toEqual({ text: "Select all 5", enabled: true })
  })

  it("does not offer to select all rows without a matching row, and still offers to remove the selected rows", () => {
    const html = bar({ count: 2, matching: 0 })
    expect(buttonsIn(html)).toEqual([{ text: "Select all 0", enabled: false }, { text: "Clear the selection", enabled: true }, { text: EXPORT, enabled: true }])
    // The view does not wait for the matching rows.
    expect(html).not.toContain("aria-busy")
    // One matching row is a row to add.
    expect(buttonsIn(bar({ count: 2, matching: 1 }))[0]).toEqual({ text: "Select all 1", enabled: true })
  })

  it.each(["refused", "failed"] as const)("tells the problem %s of the last change", (problem) => {
    const html = bar({ view: "samples", count: 3, problem })
    expect(/<p role="alert"[^>]*>(.*?)<\/p>/.exec(html)?.[1]).toBe(problemText("samples", problem))
  })

  it("has a name for a reader who does not see the page, with the kind of row of the view", () => {
    expect(bar()).toContain("aria-label=\"Selected patients\"")
    expect(bar({ view: "samples" })).toContain("aria-label=\"Selected samples\"")
  })
})
