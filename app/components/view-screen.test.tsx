import { describe, expect, it } from "vitest"

import { exampleConfig } from "~/data-files/_config"
import { emptyState, withTable, withValue, type UrlState } from "~/search/state"
import { ResponseError } from "~/search/view-request"
import type { ViewData, ViewResult } from "~/search/view.server"

import { buttonsIn, checkButtonsIn, checkboxesIn, groupOf, hrefOfLink, linksIn, reasonIn, render, seenIn, textOf } from "./_render"
import { ViewFailed, ViewLoading, ViewScreen, linkState } from "./view-screen"

const STATE: UrlState = { ...withTable(emptyState(), "samples", { pageSize: 10 }), values: [{ field: "sex", values: ["male"], noValue: false }] }

const RESULT: ViewResult = {
  view: "samples",
  counts: { patients: 1, samples: 2, allPatients: 4, allSamples: 7 },
  valueCounts: {
    dataTypes: [{ id: "16sSequencing", count: 1 }, { id: "metagenomeSequencing", count: 1 }, { id: "bloodTest", count: 1 }],
    fields: [{ field: "sex", values: [{ value: "female", count: 5 }, { value: "male", count: 2 }], selected: [{ value: "male", count: 2 }], noValue: null }],
  },
  selectedNotMatching: 0,
  samplesOfSelectedPatients: null,
  columns: [{ kind: "field", field: "sampleId" }],
  page: 1,
  lastPage: 1,
  rows: [{ patientId: "P2", sampleId: "S3", cells: [["S3"]] }, { patientId: "P2", sampleId: "S4", cells: [["S4"]] }],
}

function ready(result: ViewResult, state: UrlState = STATE): Extract<ViewData, { status: "ready" }> {
  return { status: "ready", view: result.view, config: exampleConfig(), metaFields: [], state, result }
}

/** The HTML of a view that a person sees before the browser reads its storage. */
function screen(data: ViewData): string {
  return seenIn(render(<ViewScreen data={data} patientsText={null} selectedText={null} />, `/${data.view}`))
}

const PATIENTS: ViewResult = { ...RESULT, view: "patients", columns: [], rows: [{ patientId: "P2", matchingSamples: 2, samples: 2, cells: [] }] }

/** The HTML of the Conditions pane, which is the first pane of a view. */
function conditionsPaneOf(html: string): string {
  return html.slice(html.indexOf("<aside"), html.indexOf("</aside>"))
}

/** The HTML of the part with the table: from the end of the Conditions pane to the Columns pane. */
function tablePartOf(html: string): string {
  return html.slice(html.indexOf("</aside>"), html.lastIndexOf("<aside"))
}

/** The forms of the HTML: the address, the method, the frame of the response, and the button. */
function formsIn(html: string): { action: string, method: string, target: string, text: string, enabled: boolean }[] {
  const attribute = (attributes: string, name: string): string => (new RegExp(`\\b${name}="([^"]*)"`).exec(attributes)?.[1] ?? "").replaceAll("&amp;", "&")
  return [...html.matchAll(/<form\b([^>]*)>(.*?)<\/form>/gs)].map(([, attributes = "", content = ""]) => ({
    action: attribute(attributes, "action"),
    method: attribute(attributes, "method"),
    target: attribute(attributes, "target"),
    text: textOf(content),
    enabled: !(/<button\b[^>]*>/.exec(content)?.[0] ?? "").includes(" disabled=\"\""),
  }))
}

describe("ViewScreen", () => {
  it("shows the counts, the table, and the pages of a result", () => {
    const text = textOf(screen(ready(RESULT)))
    expect(text).toContain("1 / 4 patients 2 / 7 samples")
    // The counts are in the Conditions pane, and not above the table.
    expect(textOf(conditionsPaneOf(screen(ready(RESULT))))).toContain("1 / 4 patients 2 / 7 samples")
    expect(textOf(tablePartOf(screen(ready(RESULT))))).not.toContain("/ 7 samples")
    expect(text).toContain("Sample ID S3 S4")
    expect(text).toContain("1–2 / 2")
  })

  it("shows the Conditions pane with the counts of the result, and the chips of the conditions in the pane and not above the table", () => {
    const html = screen(ready(RESULT))
    expect(checkboxesIn(groupOf(html, "Sex"))).toEqual([
      { text: "female", href: "/samples?v.sex=female&v.sex=male&s.size=10", checked: false, count: "5" },
      { text: "male", href: "/samples?s.size=10", checked: true, count: "2" },
    ])
    expect(textOf(conditionsPaneOf(html))).toContain("Conditions 1 condition 1 / 4 patients 2 / 7 samples 1 of 4 patients and 2 of 7 samples match the conditions. Export TSV (2 matching samples) Applied conditions Clear all Sex male Selected patients")
    expect(textOf(tablePartOf(html))).not.toContain("Sex: male")
    expect(hrefOfLink(html, "Clear all")).toBe("/samples?s.size=10")
    // The pane is before the table, so that a reader meets the conditions first.
    expect(html.indexOf("<aside")).toBeLessThan(html.indexOf("<table"))
  })

  it("shows the Columns pane after the table, with the default columns of the view before the browser reads its storage", () => {
    const html = screen(ready(RESULT))
    expect(html.lastIndexOf("<aside")).toBeGreaterThan(html.indexOf("<table"))
    expect(checkButtonsIn(groupOf(html, "Fields")).map((box) => [box.name, box.state])).toEqual([
      ["Patient ID", "on"],
      ["Sample ID", "on"],
      ["Sex", "on"],
      ["Age", "on"],
      ["Sampling date", "on"],
    ])
    expect(checkButtonsIn(groupOf(html, "Data availability")).map((box) => [box.name, box.state])).toEqual([["Data availability of Microbiome", "off"], ["Blood test: Data availability", "off"]])
    // The data of the result have no meta field, so the pane has no tree of meta fields.
    expect(html).not.toContain("Meta fields")
    expect(html).toContain("aria-busy=\"false\"")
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

  it("shows the pages above the table and below the table, and the sort order and the number of rows of a page only above the table", () => {
    // 25 rows are three pages of 10 rows.
    const html = screen(ready({ ...RESULT, counts: { ...RESULT.counts, samples: 25 }, lastPage: 3 }))
    const table = html.indexOf("<table")
    expect([...html.matchAll(/aria-label="Pages (above|below) the table"/g)].map((found) => [found[1], found.index < table])).toEqual([["above", true], ["below", false]])
    const [above, below] = [textOf(tablePartOf(html).slice(0, tablePartOf(html).indexOf("<table"))), textOf(html.slice(html.indexOf("</table>"), html.lastIndexOf("<aside")))]
    expect(above).toContain("Sort by Default Default Sample ID Rows per page 10 10 30 100 1–10 / 25 1 2 3")
    expect(below).toBe("1–10 / 25 1 2 3")
  })

  it("shows the selected rows above the table and above the pages, with no selected row before the browser reads its storage", () => {
    const html = screen(ready(RESULT))
    // The button that selects all rows has the number of matching rows of the view.
    expect(textOf(tablePartOf(html))).toContain("0 samples selected Select all 2 Sort by")
    expect(html.indexOf("0 samples selected")).toBeLessThan(html.indexOf("<table"))
    expect(checkButtonsIn(/<table.*<\/table>/s.exec(html)?.[0] ?? "")).toEqual([
      { name: "Select the samples of this page", text: "", state: "off" },
      { name: "Select the sample S3", text: "", state: "off" },
      { name: "Select the sample S4", text: "", state: "off" },
    ])
    expect(textOf(screen(ready(PATIENTS)))).toContain("0 patients selected Select all 1 Sort by Default Default Samples Rows per page")
  })

  it("offers the TSV export of all matching rows below the counts in the Conditions pane, with the number of matching rows of the view, at the address of the conditions and the sort order of the view", () => {
    const sorted: UrlState = withTable(withTable(STATE, "samples", { sort: { by: { kind: "field", field: "age" }, descending: true }, page: 2 }), "patients", { sort: { by: { kind: "matchingSamples" }, descending: false } })
    const samples = screen(ready(RESULT, sorted))
    expect(formsIn(samples)).toEqual([{ action: "/tsv/samples?v.sex=male&s.sort=f%3Aage&s.desc=1", method: "post", target: "tsv-export-samples-matching", text: "Export TSV (2 matching samples)", enabled: true }])
    expect(formsIn(conditionsPaneOf(samples))).toHaveLength(1)
    expect(formsIn(tablePartOf(samples))).toEqual([])
    const patients = screen(ready(PATIENTS, sorted))
    expect(formsIn(patients)).toEqual([{ action: "/tsv/patients?v.sex=male&p.sort=n", method: "post", target: "tsv-export-patients-matching", text: "Export TSV (1 matching patient)", enabled: true }])
    expect(samples).not.toContain("role=\"alert\"")
  })

  it("does not offer the TSV export of the selected rows without a selected row, which is the view before the browser reads its storage", () => {
    expect(textOf(screen(ready(RESULT)))).not.toContain("selected samples)")
    expect(textOf(screen(ready(PATIENTS)))).not.toContain("selected patients)")
  })

  it("offers no TSV export without a result", () => {
    expect(formsIn(screen({ status: "missing", view: "patients" }))).toEqual([])
    expect(formsIn(screen({ status: "invalidUrl", view: "samples", problems: ["a problem"] }))).toEqual([])
  })

  it("has only the name of the app and the links to the two views in the bar at the top", () => {
    const bar = (html: string): string => textOf(/<header\b.*?<\/header>/s.exec(html)?.[0] ?? "")
    expect(bar(screen(ready(RESULT)))).toBe("MeDIA Patients Samples")
    expect(bar(screen({ status: "missing", view: "patients" }))).toBe("MeDIA Patients Samples")
  })

  it("shows the condition on the selected patients in the Samples view: as a choice and as a chip of the Conditions pane, and in place of the text for no matching row", () => {
    const active: UrlState = { ...STATE, selectedPatients: true }
    const html = screen(ready({ ...RESULT, counts: { ...RESULT.counts, patients: 0, samples: 0 }, rows: [] }, active))
    expect(checkboxesIn(groupOf(html, "Selected patients"))).toEqual([{ text: "Only the samples of the selected patients", href: "/samples?v.sex=male&s.size=10", checked: true, count: "" }])
    expect(textOf(conditionsPaneOf(html))).toContain("Conditions 2 conditions 0 / 4 patients 0 / 7 samples 0 of 4 patients and 0 of 7 samples match the conditions. Export TSV (0 matching samples) No sample matches the conditions, so a TSV file would have no row. Applied conditions Clear all Selected patients 0 Sex male Selected patients 0 Only the samples of the selected patients")
    expect(textOf(html)).toContain("No patient is selected, so no sample matches the condition on the selected patients.")
    // A table without a row for another reason has the text for no matching row.
    expect(textOf(screen(ready({ ...RESULT, rows: [] })))).toContain("No sample matches the conditions.")
  })

  it("does not show the condition on the selected patients in the Patients view, which does not have the condition", () => {
    const html = screen(ready({ ...PATIENTS, rows: [] }, { ...STATE, selectedPatients: true }))
    expect(html).not.toContain("Only the samples of the selected patients")
    expect(textOf(html)).not.toContain("Selected patients")
    expect(textOf(html)).toContain("No patient matches the conditions.")
  })

  it("shows the problems of a URL, then why the view has no result, and then a link to the view without conditions", () => {
    const html = screen({ status: "invalidUrl", view: "samples", problems: ["The data have no field \"height\".", "\"0\" is not the number of a page."] })
    expect(textOf(html)).toContain("The URL does not fit the loaded data. The data have no field \"height\". \"0\" is not the number of a page. The view shows no result, because the URL asks for another result than the data can give. Open the view without conditions")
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

  it("does not offer the TSV export of all matching rows without a matching row, and tells why", () => {
    const html = conditionsPaneOf(screen(ready({ ...RESULT, counts: { ...RESULT.counts, patients: 0, samples: 0 }, rows: [] })))
    expect(formsIn(`${html}</aside>`).map((form) => form.enabled)).toEqual([false])
    expect(reasonIn(html)).toBe("No sample matches the conditions, so a TSV file would have no row.")
    expect(reasonIn(conditionsPaneOf(screen(ready(RESULT))))).toBeNull()
  })

  it("has the number of matching rows in the export button in a part that is pale while the view waits for another result", () => {
    expect(screen(ready(RESULT))).toMatch(/Export TSV (<!-- -->)?<span class="[^"]*group-aria-busy\/view:opacity-60[^"]*">\(2 matching samples\)<\/span>/)
  })

  it("starts a view with a result with the buttons that skip to the table and to the Columns pane, and has the two parts with the ids of the buttons", () => {
    const html = screen(ready(RESULT))
    expect(buttonsIn(html.slice(0, html.indexOf("<header"))).map((button) => button.text)).toEqual(["Skip to the table", "Skip to the Columns pane"])
    expect(html).toMatch(/<section id="view-table" tabindex="-1" aria-label="Table of samples"/)
    expect(html).toMatch(/<aside id="view-columns" tabindex="-1"/)
    expect(screen(ready(PATIENTS))).toContain("aria-label=\"Table of patients\"")
  })

  it("has no button that skips to a part for a view without a result", () => {
    for (const html of [screen({ status: "missing", view: "patients" }), render(<ViewLoading view="samples" />, "/samples")]) {
      expect(html).not.toContain("Skip to")
    }
  })
})

describe("ViewLoading", () => {
  it("tells that the view loads its rows, in the colors of the view, before the first result", () => {
    const patients = render(<ViewLoading view="patients" />, "/patients")
    expect(textOf(patients)).toContain("Loading the patients…")
    expect(patients).toContain("data-view=\"patients\"")
    expect(patients).toContain("aria-busy=\"true\"")
    expect(patients).not.toContain("<table")
    expect(patients).not.toContain("<aside")
    const samples = render(<ViewLoading view="samples" />, "/samples")
    expect(textOf(samples)).toContain("Loading the samples…")
    expect((/<a aria-current="page"[^>]*>([^<]*)</.exec(samples))?.[1]).toBe("Samples")
  })

  it("links to the two views with the query of the address, so that the conditions stay in the other view", () => {
    const html = render(<ViewLoading view="patients" />, "/patients?v.sex=male&s.size=10")
    expect(hrefOfLink(html, "Patients")).toBe("/patients?v.sex=male&s.size=10")
    expect(hrefOfLink(html, "Samples")).toBe("/samples?v.sex=male&s.size=10")
    expect(hrefOfLink(render(<ViewLoading view="samples" />, "/samples"), "Patients")).toBe("/patients")
  })
})

describe("linkState", () => {
  const data = ready(RESULT)
  const female = withValue(data.config, emptyState(), "sex", "female", true)

  it("is the state of the result while the app does not move to another URL", () => {
    expect(linkState(data, undefined)).toEqual(STATE)
  })

  it("is the state of the URL that the app moves to, so that a second change keeps the first change", () => {
    expect(linkState(data, { pathname: "/samples", search: "?v.sex=female" })).toEqual(female)
    expect(linkState(data, { pathname: "/patients", search: "?v.sex=female" })).toEqual(female)
    expect(linkState(data, { pathname: "/samples", search: "" })).toEqual(emptyState())
  })

  it("is the state of the result while the app moves to a URL that is not a view, or to a URL that does not fit the data", () => {
    expect(linkState(data, { pathname: "/", search: "?v.sex=female" })).toEqual(STATE)
    expect(linkState(data, { pathname: "/values", search: "?v.sex=female" })).toEqual(STATE)
    expect(linkState(data, { pathname: "/samples", search: "?v.height=170" })).toEqual(STATE)
  })
})

describe("ViewFailed", () => {
  const failed = (error: unknown): string => render(<ViewFailed view="samples" error={error} />, "/samples?v.sex=male")
  const notice = (html: string): string => textOf(/<main\b.*<\/main>/s.exec(html)?.[0] ?? "")

  it("offers first to try again, with a filled button, and then to reset the columns", () => {
    const html = failed(new ResponseError("the result", 500))
    expect(notice(html)).toBe("The view failed to load. Try again. If the view fails again, then reset the columns of this view. Try again Reset the columns")
    expect(buttonsIn(html).map((button) => button.text)).toEqual(["Try again", "Reset the columns"])
    const [first = "", second = ""] = [...html.matchAll(/<button\b[^>]*class="([^"]*)"/g)].map(([, classes = ""]) => classes)
    expect(first.split(" ")).toContain("bg-view")
    expect(second.split(" ")).not.toContain("bg-view")
  })

  it("offers only to go back for a URL that is too long for the web server", () => {
    const html = failed(new ResponseError("the result", 431))
    expect(notice(html)).toBe("The view failed to load. The conditions have too many values, so the URL is too long for the web server. Go back, and select fewer values. Go back")
    expect(buttonsIn(html).map((button) => button.text)).toEqual(["Go back"])
  })

  it("offers to try again for a failure that is not an answer of the web server", () => {
    expect(buttonsIn(failed(new TypeError("Failed to fetch"))).map((button) => button.text)).toEqual(["Try again", "Reset the columns"])
  })
})
