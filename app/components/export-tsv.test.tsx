import { describe, expect, it } from "vitest"

import type { View } from "~/search/conditions"
import type { TsvRows } from "~/search/tsv-request"

import { attributeOf, reasonIn, render, textOf } from "./_render"
import { EXPORT_PROBLEM_TEXT, ExportFrame, ExportTsv, NO_COLUMN_TEXT, exportSelectedText, exportText, noRowText } from "./export-tsv"

const BODY = { columns: null, selectedPatients: [], rows: null, time: "2026-12-30T093005" }

function button(closed: string | false = false, label?: string, view: View = "samples", rows: TsvRows = "matching"): string {
  return render(<ExportTsv view={view} rows={rows} href="/tsv/samples?v.sex=male&s.sort=f%3Aage" body={() => BODY} closed={closed} onPress={() => undefined} label={label}>{label === undefined ? "Export TSV (2 matching samples)" : "Export TSV"}</ExportTsv>)
}

describe("exportSelectedText", () => {
  it("has the number of selected rows without the kind of row, which the number of selected rows next to the button has", () => {
    expect(exportSelectedText(5)).toBe("Export TSV (5 selected)")
    expect(exportSelectedText(1234)).toBe("Export TSV (1,234 selected)")
  })
})

describe("exportText", () => {
  it("has the number and the kind of the rows of the export, in the singular for one row", () => {
    expect(exportText("patients", "matching", 397)).toBe("Export TSV (397 matching patients)")
    expect(exportText("patients", "matching", 1)).toBe("Export TSV (1 matching patient)")
    expect(exportText("patients", "matching", 0)).toBe("Export TSV (0 matching patients)")
    expect(exportText("samples", "matching", 599985)).toBe("Export TSV (599,985 matching samples)")
    expect(exportText("patients", "selected", 5)).toBe("Export TSV (5 selected patients)")
    expect(exportText("samples", "selected", 1)).toBe("Export TSV (1 selected sample)")
  })
})

describe("ExportTsv", () => {
  it("is a form that posts to the address of the export, so that the browser saves the response as a file", () => {
    const html = button()
    expect(attributeOf(html, "form", "method")).toBe("post")
    expect(attributeOf(html, "form", "action")).toBe("/tsv/samples?v.sex=male&s.sort=f%3Aage")
    expect(textOf(html)).toBe("Export TSV (2 matching samples)")
    expect(attributeOf(html, "button", "type")).toBe("submit")
    // The word `disabled` is also a part of a class name.
    expect(/<button\b[^>]*>/.exec(html)?.[0]).not.toContain(" disabled=\"\"")
    expect(reasonIn(html)).toBeNull()
  })

  it("sends the response of each button to a frame of its own, so that a request of one button does not end the request of another button", () => {
    const frames = [...render(<ExportFrame />).matchAll(/<iframe\b[^>]*\bname="([^"]*)"/g)].map(([, name]) => name)
    const buttons = (["patients", "samples"] as const).flatMap((view) => (["matching", "selected"] as const).map((rows) => attributeOf(button(false, undefined, view, rows), "form", "target")))
    expect(new Set(buttons).size).toBe(4)
    expect([...frames].sort()).toEqual([...buttons].sort())
  })

  it("has the body of the request in one field, which has no text before a press", () => {
    const html = button()
    expect(attributeOf(html, "input", "type")).toBe("hidden")
    expect(attributeOf(html, "input", "name")).toBe("body")
    expect(attributeOf(html, "input", "value")).toBeUndefined()
  })

  it("cannot be pressed for a table without a column, and tells why", () => {
    const html = button(NO_COLUMN_TEXT)
    expect(/<button\b[^>]*>/.exec(html)?.[0]).toContain(" disabled=\"\"")
    expect(reasonIn(html)).toBe(NO_COLUMN_TEXT)
    // The button names the reason for a reader who does not see the page.
    const reasonId = /<span\b[^>]*\bid="([^"]*)"[^>]*role="tooltip"/.exec(html)?.[1]
    expect(reasonId).not.toBeUndefined()
    expect(attributeOf(html, "button", "aria-describedby")).toBe(reasonId)
    expect(NO_COLUMN_TEXT).toBe("The table has no column for a TSV file. Choose a column in the Columns pane.")
  })

  it("cannot be pressed for another reason, and tells that reason", () => {
    const html = button("No sample matches the conditions, so a TSV file would have no row.")
    expect(/<button\b[^>]*>/.exec(html)?.[0]).toContain(" disabled=\"\"")
    expect(reasonIn(html)).toBe("No sample matches the conditions, so a TSV file would have no row.")
  })

  it("has no turning mark before a press", () => {
    expect(button()).not.toContain(" aria-busy=\"")
  })
})

describe("ExportTsv with a short text", () => {
  it("has the whole name of the button for a reader who does not see the page", () => {
    const html = button(false, "Export TSV (2 selected samples)")
    expect(textOf(html)).toBe("Export TSV")
    expect(attributeOf(html, "button", "aria-label")).toBe("Export TSV (2 selected samples)")
    expect(attributeOf(button(), "button", "aria-label")).toBeUndefined()
  })

  it("starts the reason at the right side of the button, because the button is at the right end of its line", () => {
    const reason = (html: string): string => /<span\b[^>]*role="tooltip"[^>]*>/.exec(html)?.[0] ?? ""
    expect(reason(button(NO_COLUMN_TEXT, "Export TSV (2 selected samples)"))).toContain("right-0")
    // The button with the whole text is at the left edge of the Conditions pane.
    expect(reason(button(NO_COLUMN_TEXT))).toContain("left-0")
  })
})

describe("ExportFrame", () => {
  it("has only frames that a person does not see", () => {
    const frames = render(<ExportFrame />).match(/<iframe\b[^>]*>/g) ?? []
    expect(frames).toHaveLength(4)
    for (const frame of frames) expect(frame).toContain(" hidden=\"\"")
  })
})

describe("EXPORT_PROBLEM_TEXT", () => {
  it("tells that the web server did not create the file, and what to do", () => {
    expect(EXPORT_PROBLEM_TEXT).toBe("The web server did not create the TSV file. Reload the page, and export again.")
  })
})

describe("noRowText", () => {
  it("tells that the file would have no row, with the kind of row of the view", () => {
    expect(noRowText("patients")).toBe("No patient matches the conditions, so a TSV file would have no row.")
    expect(noRowText("samples")).toBe("No sample matches the conditions, so a TSV file would have no row.")
  })
})
