import { describe, expect, it } from "vitest"

import { exampleConfig } from "~/data-files/_config"
import type { Column, View } from "~/search/conditions"
import { emptyState, withTable, type UrlState } from "~/search/state"

import { iconsIn, linksIn, render, textOf } from "./_render"
import { DEFAULT_ORDER, PageSizeChooser, SortChooser, TableFoot, TableTools } from "./table-tools"

const CONFIG = exampleConfig()
const field = (id: string): Column => ({ kind: "field", field: id })
const BLOOD_TEST: Column = { kind: "availability", dataType: "bloodTest" }
const FILEPATH: Column = { kind: "meta", dataType: "16sSequencing", key: "filepath" }
const COLUMNS = [field("age"), BLOOD_TEST, FILEPATH]

/** A state with a condition, a page, a number of rows, and a table of the other view, which the links keep or change. */
function stateOf(view: View, sort: UrlState[View]["sort"]): UrlState {
  const state: UrlState = { ...emptyState(), ranges: [{ field: "age", min: 20, max: null }] }
  const other: View = view === "patients" ? "samples" : "patients"
  return withTable(withTable(state, other, { page: 2, sort: { by: field("sex"), descending: true } }), view, { page: 4, pageSize: 100, sort })
}

function sortChooser(view: View, sort: UrlState[View]["sort"], columns: readonly Column[] = COLUMNS): string {
  return render(<SortChooser view={view} config={CONFIG} state={stateOf(view, sort)} columns={columns} />)
}

/** The HTML of the control of a chooser, without the list of the choices. */
function controlOf(html: string): string {
  return /<summary\b[^>]*>(.*?)<\/summary>/s.exec(html)?.[1] ?? ""
}

/** The links of the list of a chooser: the text, the address, and whether the link is the choice of the view now. */
function choicesOf(html: string): { text: string, href: string, selected: boolean }[] {
  const list = /<\/summary>(.*?)<\/details>/s.exec(html)?.[1] ?? ""
  return linksIn(list).map((link, index) => ({ ...link, selected: ([...list.matchAll(/<a\b[^>]*>/g)][index]?.[0] ?? "").includes("aria-current=\"true\"") }))
}

/** The control of the direction, which is after the list: the name, the address or `null` for a control that a person cannot press, and the icon. */
function directionOf(html: string): { label: string, href: string | null, icons: string[] } {
  const side = html.slice(html.indexOf("</details>"))
  const tag = /<(a|span)\b([^>]*)>/.exec(side)
  const attribute = (name: string): string | undefined => new RegExp(`\\b${name}="([^"]*)"`).exec(tag?.[2] ?? "")?.[1]?.replaceAll("&amp;", "&")
  return { label: attribute("aria-label") ?? "", href: tag?.[1] === "a" ? attribute("href") ?? "" : null, icons: iconsIn(side) }
}

describe("SortChooser", () => {
  it("has the default order first, and then each column of the table, with the kind of a column of a data type", () => {
    expect(DEFAULT_ORDER).toBe("Default")
    expect(choicesOf(sortChooser("samples", null)).map((choice) => choice.text)).toEqual(["Default", "Age", "Blood test: Data availability", "16S Sequencing: filepath"])
  })

  it("has the number of matching samples after the default order in the Patients view, and not in the Samples view", () => {
    expect(choicesOf(sortChooser("patients", null)).map((choice) => choice.text)).toEqual(["Default", "Matching samples", "Age", "Blood test: Data availability", "16S Sequencing: filepath"])
    expect(choicesOf(sortChooser("patients", null, [])).map((choice) => choice.text)).toEqual(["Default", "Matching samples"])
    expect(choicesOf(sortChooser("samples", null, [])).map((choice) => choice.text)).toEqual(["Default"])
  })

  it("sorts in ascending order from the first page with a column of the list, and keeps the conditions, the number of rows, and the table of the other view", () => {
    expect(choicesOf(sortChooser("samples", null))).toEqual([
      { text: "Default", href: "/samples?min.age=20&p.sort=f%3Asex&p.desc=1&p.page=2&s.size=100", selected: true },
      { text: "Age", href: "/samples?min.age=20&p.sort=f%3Asex&p.desc=1&p.page=2&s.sort=f%3Aage&s.size=100", selected: false },
      { text: "Blood test: Data availability", href: "/samples?min.age=20&p.sort=f%3Asex&p.desc=1&p.page=2&s.sort=a%3AbloodTest&s.size=100", selected: false },
      { text: "16S Sequencing: filepath", href: "/samples?min.age=20&p.sort=f%3Asex&p.desc=1&p.page=2&s.sort=m%3A%5B%2216sSequencing%22%2C%22filepath%22%5D&s.size=100", selected: false },
    ])
  })

  it("shows the column of the sort order in the control, marks the column in the list, and sorts in ascending order also from a descending order of the same column", () => {
    const html = sortChooser("samples", { by: BLOOD_TEST, descending: true })
    expect(textOf(controlOf(html))).toBe("Blood test: Data availability")
    expect(choicesOf(html).map((choice) => [choice.text, choice.selected])).toEqual([["Default", false], ["Age", false], ["Blood test: Data availability", true], ["16S Sequencing: filepath", false]])
    expect(choicesOf(html)[2]?.href).toBe("/samples?min.age=20&p.sort=f%3Asex&p.desc=1&p.page=2&s.sort=a%3AbloodTest&s.size=100")
    expect(textOf(controlOf(sortChooser("patients", { by: { kind: "matchingSamples" }, descending: false })))).toBe("Matching samples")
    expect(textOf(controlOf(sortChooser("samples", null)))).toBe("Default")
  })

  it("has a control that turns the direction around, with the icon of the direction of the table now, from the first page", () => {
    expect(directionOf(sortChooser("samples", { by: field("age"), descending: false }))).toEqual({ label: "Sort descending", href: "/samples?min.age=20&p.sort=f%3Asex&p.desc=1&p.page=2&s.sort=f%3Aage&s.desc=1&s.size=100", icons: ["arrow-up-narrow-wide"] })
    expect(directionOf(sortChooser("samples", { by: field("age"), descending: true }))).toEqual({ label: "Sort ascending", href: "/samples?min.age=20&p.sort=f%3Asex&p.desc=1&p.page=2&s.sort=f%3Aage&s.size=100", icons: ["arrow-down-wide-narrow"] })
    expect(directionOf(sortChooser("patients", { by: { kind: "matchingSamples" }, descending: false })).href).toBe("/patients?min.age=20&p.sort=n&p.desc=1&p.size=100&s.sort=f%3Asex&s.desc=1&s.page=2")
  })

  it("keeps the place of the control of the direction for the default order, which has one direction, and a person cannot press the control", () => {
    const html = sortChooser("samples", null)
    expect(directionOf(html)).toEqual({ label: "Sort descending", href: null, icons: ["arrow-up-narrow-wide"] })
    expect(html.slice(html.indexOf("</details>"))).toContain("aria-disabled=\"true\"")
  })

  it("does not use the sort order of the other view", () => {
    // The table of the Patients view of the state sorts by Sex in descending order.
    expect(textOf(controlOf(sortChooser("samples", null)))).toBe("Default")
    expect(choicesOf(sortChooser("samples", null, [field("sex")])).map((choice) => choice.selected)).toEqual([true, false])
  })
})

describe("PageSizeChooser", () => {
  const chooser = (pageSize: 10 | 30 | 100): string => render(<PageSizeChooser view="samples" state={withTable(stateOf("samples", { by: field("age"), descending: true }), "samples", { pageSize })} />)

  it("has the three numbers of rows, marks the number of the table, and each link starts at the first page and keeps the sort order", () => {
    expect(choicesOf(chooser(30))).toEqual([
      { text: "10", href: "/samples?min.age=20&p.sort=f%3Asex&p.desc=1&p.page=2&s.sort=f%3Aage&s.desc=1&s.size=10", selected: false },
      { text: "30", href: "/samples?min.age=20&p.sort=f%3Asex&p.desc=1&p.page=2&s.sort=f%3Aage&s.desc=1", selected: true },
      { text: "100", href: "/samples?min.age=20&p.sort=f%3Asex&p.desc=1&p.page=2&s.sort=f%3Aage&s.desc=1&s.size=100", selected: false },
    ])
    expect(choicesOf(chooser(100)).map((choice) => choice.selected)).toEqual([false, false, true])
  })

  it("shows the number of the table in the control", () => {
    expect(textOf(controlOf(chooser(10)))).toBe("10")
    expect(textOf(controlOf(chooser(100)))).toBe("100")
    expect(chooser(10)).toContain("aria-label=\"Rows per page: 10\"")
  })
})

describe("TableTools", () => {
  const state = withTable(emptyState(), "samples", { page: 2 })

  it("has the sort order, the number of rows of a page, and the pager, in this order", () => {
    const html = render(<TableTools view="samples" config={CONFIG} state={state} columns={COLUMNS} page={2} lastPage={34} total={1019} />)
    const places = ["Sort by", "Rows per page", "31–60 / 1,019", "aria-label=\"Pages above the table\""].map((text) => html.indexOf(text))
    expect(places.every((place) => place >= 0)).toBe(true)
    expect(places).toEqual([...places].sort((a, b) => a - b))
  })
})

describe("TableFoot", () => {
  it("has only the pager, with the name of the list of pages below the table", () => {
    const html = render(<TableFoot view="samples" state={withTable(emptyState(), "samples", { page: 2 })} page={2} lastPage={34} total={1019} />)
    expect(textOf(html).startsWith("31–60 / 1,019 1 2 3")).toBe(true)
    expect(html).toContain("aria-label=\"Pages below the table\"")
    expect(html).not.toContain("<details")
  })
})
