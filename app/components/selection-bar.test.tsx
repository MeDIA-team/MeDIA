import { describe, expect, it } from "vitest"

import type { View } from "~/search/conditions"

import { attributeOf, buttonsIn as renderedButtons, hrefOfLink, linksIn, reasonIn, render, seenIn, textOf } from "./_render"
import { SelectionBar, noMatchText, notMatchingText, problemText, selectAllText, selectedCountText, type SelectionProblem } from "./selection-bar"

interface Shown {
  view?: View
  count?: number
  notMatching?: number
  matching?: number
  selectingAll?: boolean
  canUndo?: boolean
  problem?: SelectionProblem | null
  samplesHref?: string | null
  exportProblem?: string | null
}

/** The text of the button that exports the selected rows, in the tests. */
const EXPORT = "Export the selected rows"

/** The HTML of the line, with the parts that only keep the place of controls. */
function wholeBar({ view = "patients", count = 0, notMatching = 0, matching = 83, selectingAll = false, canUndo = false, problem = null, samplesHref = null, exportProblem = null }: Shown = {}): string {
  const nothing = (): void => undefined
  return render(<SelectionBar view={view} count={count} notMatching={notMatching} matching={matching} selectingAll={selectingAll} canUndo={canUndo} problem={problem} samplesHref={samplesHref} exportSelected={<button type="submit">{EXPORT}</button>} exportProblem={exportProblem} onSelectAll={nothing} onClear={nothing} onUndo={nothing} />)
}

/** The HTML of the line that a person sees. */
function bar(shown: Shown = {}): string {
  return seenIn(wholeBar(shown))
}

/** The buttons of the HTML: the text, and whether a person can press the button. */
function buttonsIn(html: string): { text: string, enabled: boolean }[] {
  return renderedButtons(html).map(({ text, enabled }) => ({ text, enabled }))
}

/** The name of the element with the text for a reader who does not see the page, or `undefined` for an element without such a name. */
function labelOf(html: string, tag: "a" | "button", text: string): string | undefined {
  const found = [...html.matchAll(new RegExp(`<${tag}\\b([^>]*)>(.*?)</${tag}>`, "gs"))].find(([, , content = ""]) => textOf(content) === text)
  return /\baria-label="([^"]*)"/.exec(found?.[1] ?? "")?.[1]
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

describe("notMatchingText", () => {
  it("has the number, with the verb for one row and for more rows", () => {
    expect(notMatchingText(1)).toBe("(1 does not match the conditions)")
    expect(notMatchingText(3)).toBe("(3 do not match the conditions)")
    expect(notMatchingText(1234)).toBe("(1,234 do not match the conditions)")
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
  it("tells that the selection did not change, why, and what a person does next", () => {
    expect(problemText("patients", "refused")).toBe("The browser did not store the selection, so the selection did not change. The selection can be too large for the storage of the browser. Select fewer patients, or allow this site to store data in the browser.")
    expect(problemText("samples", "refused")).toBe("The browser did not store the selection, so the selection did not change. The selection can be too large for the storage of the browser. Select fewer samples, or allow this site to store data in the browser.")
    expect(problemText("patients", "failed")).toBe("The web server did not return the matching patients, so the selection did not change. Reload the page.")
    expect(problemText("samples", "failed")).toBe("The web server did not return the matching samples, so the selection did not change. Reload the page.")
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
    expect(buttonsIn(bar({ count: 1 }))).toEqual([{ text: "Select all 83", enabled: true }, { text: "Clear selection", enabled: true }, { text: EXPORT, enabled: true }])
    expect(textOf(bar({ view: "samples", count: 1 }))).toBe(`1 sample selected Select all 83 Clear selection ${EXPORT}`)
    expect(bar({ count: 0, canUndo: true, samplesHref: "/samples?selected=1" })).not.toContain(EXPORT)
  })

  it("has the button that exports the selected rows before the link to the samples of the selected patients", () => {
    expect(textOf(bar({ count: 2, samplesHref: "/samples?selected=1" }))).toBe(`2 patients selected Select all 83 Clear selection ${EXPORT} Show samples`)
  })

  it("has the light color of the view only for a selected row", () => {
    const tinted = (html: string): boolean => (/^<div[^>]*>/.exec(html)?.[0] ?? "").includes("bg-view-tint")
    expect(tinted(bar({ count: 1 }))).toBe(true)
    expect(tinted(bar({ count: 0 }))).toBe(false)
  })

  it("offers to undo only after a change of many rows, also after the change removed every selected row", () => {
    expect(buttonsIn(bar({ count: 0, canUndo: true })).map((button) => button.text)).toEqual(["Select all 83", "Undo"])
    expect(buttonsIn(bar({ count: 5, canUndo: true })).map((button) => button.text)).toEqual(["Select all 83", "Clear selection", "Undo", EXPORT])
    expect(buttonsIn(bar({ count: 5 })).map((button) => button.text)).not.toContain("Undo")
  })

  it("links to the samples of the selected patients only with a selected patient, and only with an address", () => {
    const html = bar({ count: 2, samplesHref: "/samples?v.sex=male&selected=1" })
    expect(hrefOfLink(html, "Show samples")).toBe("/samples?v.sex=male&selected=1")
    expect(linksIn(bar({ count: 0, samplesHref: "/samples?selected=1" }))).toEqual([])
    expect(linksIn(bar({ view: "samples", count: 2, samplesHref: null }))).toEqual([])
  })

  it("keeps the button that selects all rows enabled while the view waits for the matching rows, so that the button keeps the focus", () => {
    const html = bar({ count: 1, selectingAll: true })
    expect(buttonsIn(html)).toEqual([{ text: "Select all 83", enabled: true }, { text: "Clear selection", enabled: true }, { text: EXPORT, enabled: true }])
    expect(html).toContain("aria-busy=\"true\"")
    expect(bar({ count: 1 })).not.toContain(" aria-busy=\"")
  })

  it("has the number of matching rows of the view in the button that selects all rows, and not the number of selected rows", () => {
    expect(buttonsIn(bar({ count: 5, matching: 1234 }))[0]).toEqual({ text: "Select all 1,234", enabled: true })
    expect(buttonsIn(bar({ view: "samples", count: 1234, matching: 5 }))[0]).toEqual({ text: "Select all 5", enabled: true })
  })

  it("does not offer to select all rows without a matching row, and still offers to remove the selected rows", () => {
    const html = bar({ count: 2, matching: 0 })
    expect(buttonsIn(html)).toEqual([{ text: "Select all 0", enabled: false }, { text: "Clear selection", enabled: true }, { text: EXPORT, enabled: true }])
    // The view does not wait for the matching rows.
    expect(html).not.toContain(" aria-busy=\"")
    // One matching row is a row to add.
    expect(buttonsIn(bar({ count: 2, matching: 1 }))[0]).toEqual({ text: "Select all 1", enabled: true })
  })

  it("tells why a person cannot select all rows only without a matching row, with the kind of row of the view", () => {
    expect(reasonIn(bar({ matching: 0 }))).toBe("No patient matches the conditions, so there is no patient to select.")
    expect(reasonIn(bar({ view: "samples", matching: 0 }))).toBe(noMatchText("samples"))
    expect(noMatchText("samples")).toBe("No sample matches the conditions, so there is no sample to select.")
    // The wait for the matching rows ends without a step of the person, so the button has no reason.
    expect(reasonIn(bar({ matching: 5, selectingAll: true }))).toBeNull()
    expect(reasonIn(bar({ matching: 5 }))).toBeNull()
  })

  it("has a longer name for a reader who does not see the page only for a text that does not tell the whole step", () => {
    const html = bar({ count: 2, samplesHref: "/samples?selected=1" })
    expect(labelOf(html, "button", "Clear selection")).toBeUndefined()
    expect(labelOf(html, "a", "Show samples")).toBe("Show samples of the selected patients")
    expect(labelOf(html, "button", "Select all 83")).toBe("Select all 83 matching patients")
  })

  it("has the look of a button for each control, and fills only the link to the other view", () => {
    const html = bar({ count: 2, canUndo: true, samplesHref: "/samples?selected=1" })
    const classes = [...html.matchAll(/<(?:button|a)\b[^>]*class="([^"]*)"/g)].map(([, value = ""]) => value)
    // The button of the export is a button of the test.
    expect(classes).toHaveLength(4)
    expect(classes.map((value) => value.includes("border-view"))).toEqual([true, true, true, true])
    expect(classes.map((value) => value.includes("bg-view "))).toEqual([false, false, false, true])
  })

  it("shows a turning mark in the button that selects all rows only while the view waits for the matching rows", () => {
    expect(renderedButtons(bar({ selectingAll: true }))[0]?.icons).toEqual(["loader"])
    expect(renderedButtons(bar())[0]?.icons).toEqual(["list-checks"])
  })

  it.each(["refused", "failed"] as const)("tells the problem %s of the last change", (problem) => {
    const html = bar({ view: "samples", count: 3, problem })
    expect(textOf(/<p[^>]*role="alert"[^>]*>(.*?)<\/p>/.exec(html)?.[1] ?? "")).toBe(problemText("samples", problem))
  })

  it("has a name for a reader who does not see the page, with the kind of row of the view", () => {
    expect(bar()).toContain("aria-label=\"Selected patients\"")
    expect(bar({ view: "samples" })).toContain("aria-label=\"Selected samples\"")
  })

  it("has the whole name of the button that selects all rows in the label and in the title, with the kind of row of the view, in the singular for one row", () => {
    const names = (html: string): (string | undefined)[] => {
      const attributes = /<button\b([^>]*)>/.exec(html)?.[1] ?? ""
      return [/\baria-label="([^"]*)"/.exec(attributes)?.[1], /\btitle="([^"]*)"/.exec(attributes)?.[1]]
    }
    expect(names(bar())).toEqual(["Select all 83 matching patients", "Select all 83 matching patients"])
    expect(names(bar({ matching: 1 }))).toEqual(["Select all 1 matching patient", "Select all 1 matching patient"])
    expect(names(bar({ view: "samples", matching: 5881 }))).toEqual(["Select all 5,881 matching samples", "Select all 5,881 matching samples"])
  })

  it("has the number of matching rows in a part that is pale while the view waits for another result", () => {
    expect(bar()).toMatch(/Select all (<!-- -->)?<span class="[^"]*group-aria-busy\/view:opacity-60[^"]*">83<\/span>/)
  })

  it("tells how many selected rows do not match the conditions, in the status of the number, only for such a row", () => {
    const status = (html: string): string => textOf(/<p role="status"[^>]*>(.*?)<\/p>/s.exec(html)?.[1] ?? "")
    expect(status(bar({ view: "samples", count: 5, notMatching: 3 }))).toBe("5 samples selected (3 do not match the conditions)")
    expect(status(bar({ count: 1, notMatching: 1 }))).toBe("1 patient selected (1 does not match the conditions)")
    expect(status(bar({ count: 5 }))).toBe("5 patients selected")
    // The number belongs to the result before a change of the conditions while the view waits for the next result.
    expect(bar({ count: 5, notMatching: 3 })).toMatch(/<span class="[^"]*group-aria-busy\/view:opacity-60[^"]*"> ?\(3 do not/)
  })

  it("keeps the place of the controls for the selected rows without a selected row, so that the table does not move after the first press", () => {
    const kept = (html: string): string[] => [...html.matchAll(/<div data-kept-place="true"([^>]*)>(.*?)<\/div>/gs)].map(([, attributes = "", content = ""]) => {
      // A person does not see, press, or hear a part that is invisible.
      expect(attributeOf(`<div${attributes}>`, "div", "class")?.split(" ")).toContain("invisible")
      return textOf(content)
    })
    expect(kept(wholeBar({ samplesHref: "/samples?selected=1" }))).toEqual(["Clear selection", `${EXPORT} Show samples`])
    expect(kept(wholeBar({ view: "samples" }))).toEqual(["Clear selection", EXPORT])
    expect(kept(wholeBar({ count: 1, samplesHref: "/samples?selected=1" }))).toEqual([])
    // The part of the steps has the same place with and without a selected row.
    const place = /class="(?:invisible )?(ml-auto [^"]*)"/
    expect(place.exec(wholeBar())?.[1]).toBe(place.exec(wholeBar({ count: 1 }))?.[1])
  })

  it("tells a problem of the export of the selected rows as an alert, also without a problem of the selection", () => {
    const html = bar({ count: 2, exportProblem: "The export failed." })
    expect([...html.matchAll(/<p[^>]*role="alert"[^>]*>(.*?)<\/p>/g)].map(([, text = ""]) => textOf(text))).toEqual(["The export failed."])
    expect(bar({ count: 2 })).not.toContain("role=\"alert\"")
  })
})
