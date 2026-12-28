import { describe, expect, it } from "vitest"

import { exampleConfig } from "~/data-files/_config"
import { emptyState, withTable, type UrlState } from "~/search/state"
import type { ViewData, ViewResult } from "~/search/view.server"

import { hrefOfLink, linksIn, render, textOf } from "./_render"
import { ViewScreen } from "./view-screen"

const STATE: UrlState = { ...withTable(emptyState(), "samples", { pageSize: 10 }), values: [{ field: "sex", values: ["male"], noValue: false }] }

const RESULT: ViewResult = {
  view: "samples",
  counts: { patients: 1, samples: 2, allPatients: 4, allSamples: 7 },
  columns: [{ kind: "field", field: "sampleId" }],
  page: 1,
  lastPage: 1,
  rows: [{ patientId: "P2", sampleId: "S3", cells: [["S3"]] }, { patientId: "P2", sampleId: "S4", cells: [["S4"]] }],
}

function ready(result: ViewResult | null): ViewData {
  return { status: "ready", view: "samples", config: exampleConfig(), metaFields: [], state: STATE, result }
}

function screen(data: ViewData): string {
  return render(<ViewScreen data={data} />, `/${data.view}`)
}

describe("ViewScreen", () => {
  it("shows the counts, the table, and the pages of a result", () => {
    const text = textOf(screen(ready(RESULT)))
    expect(text).toContain("2 / 7 samples 1 / 4 patients")
    expect(text).toContain("Sample ID S3 S4")
    expect(text).toContain("1–2 of 2")
  })

  it("has the colors of the view, and marks the link of the open view", () => {
    const samples = screen(ready(RESULT))
    expect(samples).toContain("data-view=\"samples\"")
    expect((/<a aria-current="page"[^>]*>([^<]*)</.exec(samples))?.[1]).toBe("Samples")
    const patients = screen({ status: "missing", view: "patients" })
    expect(patients).toContain("data-view=\"patients\"")
    expect((/<a aria-current="page"[^>]*>([^<]*)</.exec(patients))?.[1]).toBe("Patients")
  })

  it("links to the two views with the same query, so that the conditions stay in the other view", () => {
    const html = screen(ready(RESULT))
    expect(hrefOfLink(html, "Patients")).toBe("/patients?v.sex=male&s.size=10")
    expect(hrefOfLink(html, "Samples")).toBe("/samples?v.sex=male&s.size=10")
  })

  it("tells that the browser loads the result for the condition on the selected patients, for which the server has no ids", () => {
    const html = screen(ready(null))
    expect(textOf(html)).toContain("Loading the samples of the selected patients…")
    expect(html).not.toContain("<table")
  })

  it("shows the problems of a URL and no result, with a link to the view without conditions", () => {
    const html = screen({ status: "invalidUrl", view: "samples", problems: ["The data have no field \"height\".", "\"0\" is not the number of a page."] })
    expect(textOf(html)).toContain("The URL does not fit the loaded data.")
    expect(textOf(html)).toContain("The data have no field \"height\".")
    expect(textOf(html)).toContain("\"0\" is not the number of a page.")
    expect(html).not.toContain("<table")
    expect(hrefOfLink(html, "Open the view without conditions")).toBe("/samples")
    expect(linksIn(html).map((link) => link.href)).toEqual(["/patients", "/samples", "/samples"])
  })

  it("tells to load the data files if the app has no data", () => {
    const html = screen({ status: "missing", view: "patients" })
    expect(textOf(html)).toContain("The app has no data.")
    expect(textOf(html)).toContain("data:load")
    expect(linksIn(html).map((link) => link.href)).toEqual(["/patients", "/samples"])
  })

  it("tells to load the data files again for a database file of another version", () => {
    const text = textOf(screen({ status: "otherFormat", view: "samples" }))
    expect(text).toContain("The app cannot read the database file.")
    expect(text).toContain("data:load")
  })
})
