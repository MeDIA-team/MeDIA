import { describe, expect, it } from "vitest"

import { render, textOf } from "./_render"
import { EXPORT_PROBLEM_TEXT, ExportFrame, ExportTsv, NO_COLUMN_TEXT, exportText } from "./export-tsv"

const BODY = { columns: null, selectedPatients: [], rows: null, time: "2026-12-30T093005" }

function button(noColumn = false): string {
  return render(<ExportTsv href="/tsv/samples?v.sex=male&s.sort=f%3Aage" body={() => BODY} noColumn={noColumn} onPress={() => undefined}>Export TSV (2 matching samples)</ExportTsv>)
}

/** The value of an attribute of the first element with the tag. */
function attributeOf(html: string, tag: string, name: string): string | undefined {
  const attributes = new RegExp(`<${tag}\\b([^>]*)>`).exec(html)?.[1] ?? ""
  return new RegExp(`\\b${name}="([^"]*)"`).exec(attributes)?.[1]?.replaceAll("&amp;", "&")
}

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
    expect(html).not.toContain("title=")
  })

  it("sends the response to the frame, so that a response that is not a file does not replace the page", () => {
    const frame = attributeOf(render(<ExportFrame />), "iframe", "name")
    expect(frame).toBe("tsv-export")
    expect(attributeOf(button(), "form", "target")).toBe(frame)
  })

  it("has the body of the request in one field, which has no text before a press", () => {
    const html = button()
    expect(attributeOf(html, "input", "type")).toBe("hidden")
    expect(attributeOf(html, "input", "name")).toBe("body")
    expect(attributeOf(html, "input", "value")).toBeUndefined()
  })

  it("cannot be pressed for a table without a column, and tells why", () => {
    const html = button(true)
    expect(/<button\b[^>]*>/.exec(html)?.[0]).toContain(" disabled=\"\"")
    expect(attributeOf(html, "button", "title")).toBe(NO_COLUMN_TEXT)
    expect(NO_COLUMN_TEXT).toBe("The table has no column for a TSV file. Choose a column in the Columns pane.")
  })
})

describe("ExportFrame", () => {
  it("is a frame that a person does not see", () => {
    expect(/<iframe\b[^>]*>/.exec(render(<ExportFrame />))?.[0]).toContain(" hidden=\"\"")
  })
})

describe("EXPORT_PROBLEM_TEXT", () => {
  it("tells that the web server did not create the file, and what to do", () => {
    expect(EXPORT_PROBLEM_TEXT).toBe("The web server did not create the TSV file. Open the page again.")
  })
})
