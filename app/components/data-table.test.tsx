import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { exampleConfig } from "~/data-files/_config"
import type { Config } from "~/data-files/config"
import type { Column } from "~/search/conditions"
import type { Cell, PatientRow, SampleRow } from "~/search/rows.server"
import { emptyState, withTable, type UrlState } from "~/search/state"
import type { ViewResult } from "~/search/view.server"

import { checkButtonsIn, hrefOfLink, linksIn, render, textOf } from "./_render"
import { CellContent, DataTable, columnLabel } from "./data-table"

const CONFIG = exampleConfig()
const COUNTS = { patients: 0, samples: 0, allPatients: 0, allSamples: 0 }
const VALUE_COUNTS = { dataTypes: [], fields: [] }
const field = (id: string): Column => ({ kind: "field", field: id })
const BLOOD_TEST: Column = { kind: "availability", dataType: "bloodTest" }
const FILEPATH: Column = { kind: "meta", dataType: "16sSequencing", key: "filepath" }

function patients(columns: Column[], rows: PatientRow[]): ViewResult {
  return { view: "patients", counts: COUNTS, valueCounts: VALUE_COUNTS, columns, page: 1, lastPage: 1, rows }
}

function samples(columns: Column[], rows: SampleRow[]): ViewResult {
  return { view: "samples", counts: COUNTS, valueCounts: VALUE_COUNTS, columns, page: 1, lastPage: 1, rows }
}

/** @param selected The ids of the selected rows. */
function table(result: ViewResult, state: UrlState = emptyState(), config: Config = CONFIG, selected: readonly string[] = [], noSelectedPatient = false): string {
  return render(<DataTable config={config} state={state} result={result} rowsOf="/rows" selection={{ ids: new Set(selected), press: () => undefined }} noSelectedPatient={noSelectedPatient} />)
}

/** The rows of the body: the attributes of the row, and the HTML of each cell. */
function rowsOf(html: string): { attributes: string, cells: string[] }[] {
  const body = /<tbody[^>]*>(.*)<\/tbody>/s.exec(html)?.[1] ?? ""
  return [...body.matchAll(/<tr([^>]*)>(.*?)<\/tr>/gs)].map(([, attributes = "", row = ""]) => ({ attributes, cells: [...row.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(([, cell = ""]) => cell) }))
}

/** The text of each cell of each row of the body, without the cell of the checkbox, which is the first cell. */
function bodyOf(html: string): string[][] {
  return rowsOf(html).map((row) => row.cells.slice(1).map(textOf))
}

/** The checkbox of the header of the table, or `undefined` for a header without a checkbox. */
function headerBox(html: string) {
  return checkButtonsIn(/<thead>.*<\/thead>/s.exec(html)?.[0] ?? "")[0]
}

function content(cell: Cell, type: "string" | "integer" | "date" = "string"): string {
  return renderToStaticMarkup(<CellContent cell={cell} type={type} />)
}

describe("columnLabel", () => {
  it("is the label of the field, the label of the data type, or the label of the data type with the name of the meta field", () => {
    expect(columnLabel(CONFIG, field("age"))).toEqual({ label: "Age", title: "Age" })
    expect(columnLabel(CONFIG, BLOOD_TEST)).toEqual({ label: "Blood test", title: "Blood test: Data availability" })
    expect(columnLabel(CONFIG, FILEPATH)).toEqual({ label: "16S Sequencing: filepath", title: "16S Sequencing: filepath" })
  })

  it("is the id for an empty label, so that the header has a text", () => {
    const config: Config = {
      filter: { fields: [{ id: "sex", label: "", type: "string" }] },
      selector: { dataAvailabilityLabel: "Available", dataType: [{ id: "bloodTest", label: "" }] },
    }
    expect(columnLabel(config, field("sex")).label).toBe("sex")
    expect(columnLabel(config, BLOOD_TEST)).toEqual({ label: "bloodTest", title: "bloodTest: Available" })
    expect(columnLabel(config, { kind: "meta", dataType: "bloodTest", key: "IgE" }).label).toBe("bloodTest: IgE")
  })
})

describe("CellContent", () => {
  it("shows a mark for a cell without a value", () => {
    expect(textOf(content([]))).toBe("—")
    expect(content([], "integer")).toContain("aria-label=\"No value\"")
  })

  it("shows whether the data of a data type are available, with a name for a reader who does not see the color", () => {
    expect(content(true)).toContain("aria-label=\"Available\"")
    expect(content(true)).toContain("bg-view")
    expect(content(false)).toContain("aria-label=\"Not available\"")
    expect(content(false)).not.toContain("bg-view")
  })

  it("shows up to three texts, each in a line of its own", () => {
    expect(content(["a", "b", "c"])).toBe("<div class=\"max-w-72 truncate\" title=\"a\">a</div><div class=\"max-w-72 truncate\" title=\"b\">b</div><div class=\"max-w-72 truncate\" title=\"c\">c</div>")
    expect(content(["a", "b", "c"])).not.toContain("more")
  })

  it("shows three of more than three texts, and the other texts after the reader opens the texts", () => {
    const html = content(["a", "b", "c", "d", "e"])
    const [shown = "", hidden = ""] = html.split("<details>")
    expect(textOf(shown)).toBe("a b c")
    expect(textOf(hidden)).toBe("2 more d e")
    expect(hidden).toContain("<summary")
    expect(textOf(content(["a", "b", "c", "d"]))).toBe("a b c 1 more d")
  })

  it("has the whole text in the title, because a long text ends with an ellipsis", () => {
    const long = "/data/microbiome/".repeat(20)
    expect(content([long])).toContain(`title="${long}"`)
    expect(content([long])).toContain("truncate")
  })

  it("shows a text with a character of HTML as text", () => {
    expect(textOf(content(["<b>&\"'"]))).toBe("<b>&\"'")
    expect(content(["<b>"])).not.toContain("<b>")
  })

  it("shows a mark for an empty text, which differs from no value", () => {
    expect(textOf(content([""]))).toBe("(empty text)")
    expect(textOf(content(["", "a"]))).toBe("(empty text) a")
  })

  it("shows up to three numbers or dates in one line", () => {
    expect(textOf(content([30], "integer"))).toBe("30")
    expect(textOf(content([9, 30, 35], "integer"))).toBe("9, 30, 35")
    expect(textOf(content(["2019-06-01", "2020-03-01"], "date"))).toBe("2019-06-01, 2020-03-01")
    expect(content([9, 30, 35], "integer")).not.toContain("title=")
  })

  it("shows the smallest and the largest of more than three numbers or dates, and all values in the title", () => {
    expect(textOf(content([-5, 9, 30, 100], "integer"))).toBe("-5 – 100")
    expect(content([-5, 9, 30, 100], "integer")).toContain("title=\"-5, 9, 30, 100\"")
    expect(textOf(content(["2018-05-05", "2019-06-01", "2020-01-01", "2021-02-01"], "date"))).toBe("2018-05-05 – 2021-02-01")
  })

  it("shows a large number without a separator, because a number can be an identifier", () => {
    expect(textOf(content([Number.MAX_SAFE_INTEGER], "integer"))).toBe("9007199254740991")
  })
})

describe("DataTable", () => {
  it("has a header for each chosen column, in the order of the columns", () => {
    const html = table(samples([field("sampleId"), field("age"), BLOOD_TEST, FILEPATH], []))
    expect(linksIn(/<thead>.*<\/thead>/s.exec(html)?.[0] ?? "").map((link) => link.text)).toEqual(["Sample ID", "Age", "Blood test", "16S Sequencing: filepath"])
    expect(html).toContain("title=\"Blood test: Data availability\"")
  })

  it("has the column of the number of matching samples first in the Patients view, also without a chosen column", () => {
    const rows: PatientRow[] = [
      { patientId: "P1", matchingSamples: 1, samples: 9, cells: [["P1"], [30, 31]] },
      { patientId: "P2", matchingSamples: 12, samples: 12, cells: [["P2"], []] },
    ]
    const html = table(patients([field("patientId"), field("age")], rows))
    expect(linksIn(html).map((link) => link.text)).toEqual(["Matching samples", "Patient ID", "Age"])
    expect(bodyOf(html)).toEqual([["1 of 9", "P1", "30, 31"], ["12 of 12", "P2", "—"]])

    const none = table(patients([], rows))
    expect(linksIn(none).map((link) => link.text)).toEqual(["Matching samples"])
    expect(bodyOf(none)).toEqual([["1 of 9"], ["12 of 12"]])
  })

  it("has a row for each sample, with a cell for each column and no column of matching samples", () => {
    const rows: SampleRow[] = [
      { patientId: "P1", sampleId: "S1", cells: [["S1"], ["female"], [30], ["2019-06-01"], true, []] },
      { patientId: "P2", sampleId: "S3", cells: [["S3"], ["male"], [40], [], false, ["/data/S3_1.fastq", "/data/S3_2.fastq"]] },
    ]
    const html = table(samples([field("sampleId"), field("sex"), field("age"), field("samplingDate"), BLOOD_TEST, FILEPATH], rows))
    expect(textOf(html)).not.toContain("Matching samples")
    expect(bodyOf(html)).toEqual([
      ["S1", "female", "30", "2019-06-01", "", "—"],
      ["S3", "male", "40", "—", "", "/data/S3_1.fastq /data/S3_2.fastq"],
    ])
    expect(html.match(/aria-label="Available"/g)).toHaveLength(1)
    expect(html.match(/aria-label="Not available"/g)).toHaveLength(1)
  })

  it("tells where to choose a column, and has no table, for the Samples view without a column", () => {
    const html = table(samples([], [{ patientId: "P1", sampleId: "S1", cells: [] }]))
    expect(html).not.toContain("<table")
    expect(textOf(html)).toBe("The table has no column. Choose a column in the Columns pane.")
    expect(textOf(table(samples([], [])))).toBe("The table has no column. Choose a column in the Columns pane.")
  })

  it("shortens the numbers of a column of an integer field, and not the texts of a meta field that look like numbers", () => {
    const rows: SampleRow[] = [{ patientId: "P1", sampleId: "S1", cells: [[1, 2, 3, 4], ["1", "2", "3", "4"]] }]
    expect(bodyOf(table(samples([field("age"), { kind: "meta", dataType: "bloodTest", key: "IgE" }], rows)))).toEqual([["1 – 4", "1 2 3 1 more 4"]])
  })

  it("tells that no row matches, with the kind of row of the view", () => {
    expect(textOf(table(patients([field("age")], [])))).toContain("No patient matches the conditions.")
    expect(textOf(table(samples([field("age")], [])))).toContain("No sample matches the conditions.")
    expect(textOf(table(samples([field("age")], [{ patientId: "P1", sampleId: "S1", cells: [[1]] }])))).not.toContain("matches the conditions")
  })

  it("tells that no patient is selected, in place of the text for no matching row, for the condition on the selected patients without a selected patient", () => {
    const text = textOf(table(samples([field("age")], []), emptyState(), CONFIG, [], true))
    expect(text).toContain("No patient is selected, so no sample matches the condition on the selected patients. Select patients in the Patients view, or remove the condition.")
    expect(text).not.toContain("No sample matches the conditions.")
  })

  describe("the checkbox of a row", () => {
    const patientRows: PatientRow[] = [
      { patientId: "P1", matchingSamples: 1, samples: 2, cells: [[30]] },
      { patientId: "P 2", matchingSamples: 2, samples: 2, cells: [[40]] },
    ]
    // Two samples of one patient.
    const sampleRows: SampleRow[] = [
      { patientId: "P1", sampleId: "S1", cells: [[30]] },
      { patientId: "P1", sampleId: "S2", cells: [[31]] },
    ]

    it("is the first cell of each row, has the id of the patient in its name, and is on for a selected patient", () => {
      const rows = rowsOf(table(patients([field("age")], patientRows), emptyState(), CONFIG, ["P 2", "P9"]))
      expect(rows.map((row) => checkButtonsIn(row.cells[0] ?? ""))).toEqual([
        [{ name: "Select the patient P1", text: "", state: "off" }],
        [{ name: "Select the patient P 2", text: "", state: "on" }],
      ])
      expect(rows.map((row) => row.cells.slice(1).flatMap(checkButtonsIn))).toEqual([[], []])
    })

    it("has the id of the sample in the Samples view, so that two samples of one patient have two checkboxes", () => {
      // The id of the patient is not the id of a row of the Samples view.
      const rows = rowsOf(table(samples([field("age")], sampleRows), emptyState(), CONFIG, ["S2", "P1"]))
      expect(rows.map((row) => checkButtonsIn(row.cells[0] ?? ""))).toEqual([
        [{ name: "Select the sample S1", text: "", state: "off" }],
        [{ name: "Select the sample S2", text: "", state: "on" }],
      ])
    })

    it("has the light color of the view in a selected row, and not in another row", () => {
      const rows = rowsOf(table(patients([field("age")], patientRows), emptyState(), CONFIG, ["P 2"]))
      expect(rows.map((row) => row.attributes.includes("bg-view-tint"))).toEqual([false, true])
      // A row of the Samples view is selected by the id of the sample, and not by the id of the patient.
      const tinted = (selected: readonly string[]) => rowsOf(table(samples([field("age")], sampleRows), emptyState(), CONFIG, selected)).map((row) => row.attributes.includes("bg-view-tint"))
      expect(tinted(["S2"])).toEqual([false, true])
      expect(tinted(["P1"])).toEqual([false, false])
    })
  })

  describe("the checkbox of the header", () => {
    const rows: PatientRow[] = ["P1", "P2", "P3"].map((patientId) => ({ patientId, matchingSamples: 1, samples: 1, cells: [] }))
    const box = (selected: readonly string[]) => headerBox(table(patients([], rows), emptyState(), CONFIG, selected))

    it("is on if every row of the page is selected, off if no row of the page is selected, and mixed for a part of the rows", () => {
      expect(box(["P3", "P1", "P2"])).toEqual({ name: "Select the patients of this page", text: "", state: "on" })
      expect(box([])?.state).toBe("off")
      expect(box(["P2"])?.state).toBe("mixed")
    })

    it("does not count a selected row of another page", () => {
      expect(box(["P0", "P4"])?.state).toBe("off")
      expect(box(["P0", "P1", "P2", "P3", "P4"])?.state).toBe("on")
    })

    it("names the samples in the Samples view, and stands for the samples of the page, and not for their patients", () => {
      const sampleRows: SampleRow[] = [{ patientId: "P1", sampleId: "S1", cells: [[1]] }, { patientId: "P1", sampleId: "S2", cells: [[2]] }]
      const box = (selected: readonly string[]) => headerBox(table(samples([field("age")], sampleRows), emptyState(), CONFIG, selected))
      expect(box([])).toEqual({ name: "Select the samples of this page", text: "", state: "off" })
      expect(box(["S1"])?.state).toBe("mixed")
      expect(box(["S2", "S1"])?.state).toBe("on")
      expect(box(["P1"])?.state).toBe("off")
    })

    it("is not in the header of a page without a row", () => {
      expect(headerBox(table(patients([field("age")], []), emptyState(), CONFIG, ["P1"]))).toBeUndefined()
    })
  })

  describe("the link of a header", () => {
    const columns = [field("age"), BLOOD_TEST, FILEPATH]
    const sorted = (state: UrlState): string => table(samples(columns, []), state)

    it("sorts in ascending order by a column that is not the sort order, for a column of each kind", () => {
      const html = sorted(emptyState())
      expect(hrefOfLink(html, "Age")).toBe("/samples?s.sort=f%3Aage")
      expect(hrefOfLink(html, "Blood test")).toBe("/samples?s.sort=a%3AbloodTest")
      expect(hrefOfLink(html, "16S Sequencing: filepath")).toBe("/samples?s.sort=m%3A%5B%2216sSequencing%22%2C%22filepath%22%5D")
      expect(html).not.toContain("aria-sort")
    })

    it("sorts in descending order by the column of an ascending sort order, and tells the current order", () => {
      const html = sorted(withTable(emptyState(), "samples", { sort: { by: field("age"), descending: false } }))
      expect(hrefOfLink(html, "Age ▲")).toBe("/samples?s.sort=f%3Aage&s.desc=1")
      expect(hrefOfLink(html, "Blood test")).toBe("/samples?s.sort=a%3AbloodTest")
      expect(html.match(/aria-sort="[a-z]+"/g)).toEqual(["aria-sort=\"ascending\""])
    })

    it("returns to the default order from a descending sort order", () => {
      const html = sorted(withTable(emptyState(), "samples", { sort: { by: BLOOD_TEST, descending: true } }))
      expect(hrefOfLink(html, "Blood test ▼")).toBe("/samples")
      expect(html.match(/aria-sort="[a-z]+"/g)).toEqual(["aria-sort=\"descending\""])
    })

    it("starts at the first page, and keeps the conditions, the number of rows of a page, and the table of the other view", () => {
      const state: UrlState = {
        ...withTable(withTable(emptyState(), "samples", { page: 4, pageSize: 100 }), "patients", { page: 2, sort: { by: field("sex"), descending: false } }),
        ranges: [{ field: "age", min: 20, max: null }],
      }
      expect(hrefOfLink(sorted(state), "Age")).toBe("/samples?min.age=20&p.sort=f%3Asex&p.page=2&s.sort=f%3Aage&s.size=100")
    })

    it("sorts the Patients view by the number of matching samples", () => {
      const html = table(patients([field("age")], []), withTable(emptyState(), "patients", { sort: { by: { kind: "matchingSamples" }, descending: false } }))
      expect(hrefOfLink(html, "Matching samples ▲")).toBe("/patients?p.sort=n&p.desc=1")
      expect(hrefOfLink(html, "Age")).toBe("/patients?p.sort=f%3Aage")
    })

    it("does not show the sort order of the other view", () => {
      const html = table(patients([field("age")], []), withTable(emptyState(), "samples", { sort: { by: field("age"), descending: true } }))
      expect(html).not.toContain("aria-sort")
      expect(hrefOfLink(html, "Age")).toBe("/patients?p.sort=f%3Aage&s.sort=f%3Aage&s.desc=1")
    })
  })
})
