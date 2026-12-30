import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { exampleConfig } from "~/data-files/_config"
import type { Config } from "~/data-files/config"
import type { Column } from "~/search/conditions"
import type { Cell, PatientRow, SampleRow } from "~/search/rows.server"
import { emptyState, withTable, type UrlState } from "~/search/state"
import type { ViewResult } from "~/search/view.server"

import { checkButtonsIn, iconsIn, linksIn, render, textOf, togglesIn } from "./_render"
import { CellContent, DataTable, addedColumns, columnLabel } from "./data-table"

const CONFIG = exampleConfig()
const COUNTS = { patients: 0, samples: 0, allPatients: 0, allSamples: 0 }
const VALUE_COUNTS = { dataTypes: [], fields: [] }
const field = (id: string): Column => ({ kind: "field", field: id })
const BLOOD_TEST: Column = { kind: "availability", dataType: "bloodTest" }
const FILEPATH: Column = { kind: "meta", dataType: "16sSequencing", key: "filepath" }

/** The parts of a result that the table does not show. */
const OTHERS = { counts: COUNTS, valueCounts: VALUE_COUNTS, selectedNotMatching: 0, samplesOfSelectedPatients: null }

function patients(columns: Column[], rows: PatientRow[]): ViewResult {
  return { ...OTHERS, view: "patients", columns, page: 1, lastPage: 1, rows }
}

function samples(columns: Column[], rows: SampleRow[]): ViewResult {
  return { ...OTHERS, view: "samples", columns, page: 1, lastPage: 1, rows }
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

/** The texts of the headers of the columns. The first cell of the header has the checkbox of the rows, and is not a column. */
function headersOf(html: string): string[] {
  return [...(/<thead>.*<\/thead>/s.exec(html)?.[0] ?? "").matchAll(/<th\b[^>]*>(.*?)<\/th>/gs)].slice(1).map(([, header = ""]) => textOf(header))
}

/** The icons of the header of the column with the text. */
function headerIcons(html: string, text: string): string[] {
  const headers = [...(/<thead>.*<\/thead>/s.exec(html)?.[0] ?? "").matchAll(/<th\b[^>]*>(.*?)<\/th>/gs)].map(([, header = ""]) => header)
  return iconsIn(headers.find((header) => textOf(header) === text) ?? "")
}

/** The checkbox of the header of the table, or `undefined` for a header without a checkbox. */
function headerBox(html: string) {
  return checkButtonsIn(/<thead>.*<\/thead>/s.exec(html)?.[0] ?? "")[0]
}

function content(cell: Cell, type: "string" | "integer" | "date" = "string", startOnly = false): string {
  return renderToStaticMarkup(<CellContent cell={cell} type={type} startOnly={startOnly} />)
}

/** The buttons of the HTML that copy a text, in the order of the HTML. */
function copiesIn(html: string): { name: string, text: string, title: string, icons: string[], classes: string }[] {
  const attribute = (attributes: string, name: string): string => new RegExp(`\\b${name}="([^"]*)"`).exec(attributes)?.[1] ?? ""
  return [...html.matchAll(/<button\b([^>]*aria-label="Copy [^>]*)>(.*?)<\/button>/gs)].map(([, attributes = "", inner = ""]) => ({
    name: attribute(attributes, "aria-label"),
    text: textOf(inner),
    title: attribute(attributes, "title"),
    icons: iconsIn(inner),
    classes: attribute(attributes, "class"),
  }))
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

  it("has the names of the Columns pane for an empty name of the data availability columns and for an empty name of a meta field", () => {
    const unnamed: Config = { ...CONFIG, selector: { ...CONFIG.selector, dataAvailabilityLabel: "" } }
    expect(columnLabel(unnamed, BLOOD_TEST)).toEqual({ label: "Blood test", title: "Blood test: Data availability" })
    expect(columnLabel(CONFIG, { kind: "meta", dataType: "bloodTest", key: "" })).toEqual({ label: "Blood test: (empty text)", title: "Blood test: (empty text)" })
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
    const html = content(["a", "b", "c"])
    expect(copiesIn(html).map((copy) => copy.text)).toEqual(["a", "b", "c"])
    // A button with the display `flex` starts a line.
    for (const copy of copiesIn(html)) expect(copy.classes.split(" ")).toContain("flex")
    expect(html).not.toContain("more")
  })

  it("has each text as a button that copies the text, with a name that tells the copy, an icon, and a status without a text", () => {
    const html = content(["P001", "/data/a b.fastq"])
    expect(copiesIn(html).map(({ name, text, title, icons }) => ({ name, text, title, icons }))).toEqual([
      { name: "Copy P001", text: "P001", title: "P001", icons: ["copy"] },
      { name: "Copy /data/a b.fastq", text: "/data/a b.fastq", title: "/data/a b.fastq", icons: ["copy"] },
    ])
    expect([...html.matchAll(/<span role="status"[^>]*>([^<]*)<\/span>/g)].map(([, text]) => text)).toEqual(["", ""])
  })

  it("has no text and no button that copies for the texts after the first three while the texts are closed", () => {
    const html = content(["a", "b", "c", "d", "e"])
    expect(copiesIn(html).map((copy) => copy.name)).toEqual(["Copy a", "Copy b", "Copy c"])
    expect(textOf(html)).not.toMatch(/\b[de]\b/)
  })

  it("has no button that copies for a number, a date, the empty text, a cell without a value, and a data availability", () => {
    expect(copiesIn(content([30, 31], "integer"))).toEqual([])
    expect(copiesIn(content(["2019-06-01"], "date"))).toEqual([])
    expect(copiesIn(content([""]))).toEqual([])
    expect(copiesIn(content([]))).toEqual([])
    expect(copiesIn(content(true))).toEqual([])
  })

  it("shows three of more than three texts, and then a closed button with the number of the other texts", () => {
    const html = content(["a", "b", "c", "d", "e"])
    expect(textOf(html)).toBe("a b c 2 more")
    expect(togglesIn(html)).toEqual([{ text: "2 more", open: false }])
    expect(html.indexOf("aria-expanded")).toBeGreaterThan(html.indexOf("Copy c"))
    expect(textOf(content(["a", "b", "c", "d"]))).toBe("a b c 1 more")
    expect(togglesIn(content(["a", "b", "c"]))).toEqual([])
  })

  it("has a control with an arrow, without a line", () => {
    const [, classes = "", inner = ""] = /<button\b[^>]*aria-expanded="false" class="([^"]*)"[^>]*>(.*?)<\/button>/s.exec(content(["a", "b", "c", "d", "e"])) ?? []
    expect(iconsIn(inner)).toEqual(["chevron-right"])
    expect(classes).toContain("text-view")
    expect(classes).not.toContain("border")
  })

  it("shows the start and the end of a long text, and has the whole text in the title and in the name of the copy", () => {
    const long = `/data/microbiome/${"run/".repeat(20)}R0001_R1.fastq.gz`
    const [copy] = copiesIn(content([long]))
    expect(copy).toMatchObject({ name: `Copy ${long}`, text: "/data/microbiome/…/run/R0001_R1.fastq.gz", title: long })
    // Also in the texts after the first three, which a person opens.
    expect(content([long])).not.toContain("truncate")
  })

  it("shows only the start of a long text in a narrow column, and keeps the whole text in the page, so that the browser finds the text", () => {
    const id = "0a1b2c3d".repeat(8)
    expect(copiesIn(content([id], "string", true))[0]).toMatchObject({ name: `Copy ${id}`, text: id, title: id })
    expect(content([id], "string", true)).toMatch(/<span class="max-w-28 truncate">0a1b/)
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

  it("shows available data as a filled circle and data that are not available as a circle with a line only, each with its name also in the title", () => {
    const mark = (available: boolean): { classes: string[], role: string, label: string, title: string } => {
      const html = content(available)
      const read = (name: string): string => new RegExp(`\\b${name}="([^"]*)"`).exec(html)?.[1] ?? ""
      return { classes: read("class").split(" "), role: read("role"), label: read("aria-label"), title: read("title") }
    }
    expect(mark(true)).toMatchObject({ role: "img", label: "Available", title: "Available" })
    expect(mark(true).classes).toEqual(expect.arrayContaining(["rounded-full", "bg-view"]))
    expect(mark(false)).toMatchObject({ role: "img", label: "Not available", title: "Not available" })
    expect(mark(false).classes).toEqual(expect.arrayContaining(["rounded-full", "border-[1.5px]", "border-gray-400", "bg-white"]))
  })

  it("has a gray for the mark of no value that a person reads on white", () => {
    expect(content([])).toContain("class=\"text-gray-500\"")
  })
})

describe("DataTable", () => {
  it("has a header for each chosen column, in the order of the columns", () => {
    const html = table(samples([field("sampleId"), field("age"), BLOOD_TEST, FILEPATH], []))
    expect(headersOf(html)).toEqual(["Sample ID", "Age", "Blood test", "16S Sequencing: filepath"])
    expect(html).toContain("title=\"Blood test: Data availability\"")
  })

  it("has the column of the number of matching samples first in the Patients view, also without a chosen column", () => {
    const rows: PatientRow[] = [
      { patientId: "P1", matchingSamples: 1, samples: 9, cells: [["P1"], [30, 31]] },
      { patientId: "P2", matchingSamples: 12, samples: 12, cells: [["P2"], []] },
    ]
    const html = table(patients([field("patientId"), field("age")], rows))
    expect(headersOf(html)).toEqual(["Samples", "Patient ID", "Age"])
    expect(bodyOf(html)).toEqual([["1 of 9", "P1", "30, 31"], ["12 of 12", "P2", "—"]])

    const none = table(patients([], rows))
    expect(headersOf(none)).toEqual(["Samples"])
    expect(bodyOf(none)).toEqual([["1 of 9"], ["12 of 12"]])
  })

  it("has a row for each sample, with a cell for each column and no column of matching samples", () => {
    const rows: SampleRow[] = [
      { patientId: "P1", sampleId: "S1", cells: [["S1"], ["female"], [30], ["2019-06-01"], true, []] },
      { patientId: "P2", sampleId: "S3", cells: [["S3"], ["male"], [40], [], false, ["/data/S3_1.fastq", "/data/S3_2.fastq"]] },
    ]
    const html = table(samples([field("sampleId"), field("sex"), field("age"), field("samplingDate"), BLOOD_TEST, FILEPATH], rows))
    expect(headersOf(html)).toEqual(["Sample ID", "Sex", "Age", "Sampling date", "Blood test", "16S Sequencing: filepath"])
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
    expect(bodyOf(table(samples([field("age"), { kind: "meta", dataType: "bloodTest", key: "IgE" }], rows)))).toEqual([["1 – 4", "1 2 3 1 more"]])
  })

  it("tells that no row matches and what a person does next, with the kind of row of the view", () => {
    expect(textOf(table(patients([field("age")], [])))).toContain("No patient matches the conditions. Remove a condition in the Conditions pane.")
    expect(textOf(table(samples([field("age")], [])))).toContain("No sample matches the conditions. Remove a condition in the Conditions pane.")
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

  it("has only the start of a long patient id in both views, and the start and the end of another long text", () => {
    const long = "0a1b2c3d".repeat(8)
    const shown = (html: string): string[] => copiesIn(html).map((copy) => copy.text)
    const short = `${long.slice(0, 17)}…${long.slice(-22)}`
    expect(shown(table(patients([field("patientId"), field("sampleId")], [{ patientId: long, matchingSamples: 1, samples: 1, cells: [[long], [long]] }])))).toEqual([long, short])
    expect(shown(table(samples([field("patientId"), field("sampleId"), FILEPATH], [{ patientId: long, sampleId: long, cells: [[long], [long], [long]] }])))).toEqual([long, short, short])
  })

  describe("the columns that stay at the left edge", () => {
    /** For each cell of the first line of a part of the table, the place at the left edge at which the cell stays, or `null` for a cell that scrolls to the left. A cell of the header also stays at the top. */
    function stays(html: string, part: "thead" | "tbody"): (string | null)[] {
      const line = new RegExp(`<${part}[^>]*><tr[^>]*>(.*?)</tr>`, "s").exec(html)?.[1] ?? ""
      return [...line.matchAll(/<t[hd]\b[^>]*class="([^"]*)"/g)].map(([, classes = ""]) => (/\bsticky\b/.test(classes) ? /\bleft-(?:[0-9]+\b|\(--stays\))/.exec(classes)?.[0] ?? null : null))
    }
    const patientRows: PatientRow[] = [{ patientId: "P1", matchingSamples: 1, samples: 2, cells: [[30], ["male"]] }]
    const sampleRows: SampleRow[] = [{ patientId: "P1", sampleId: "S1", cells: [[30], ["male"]] }]

    it("are the column of the checkboxes and the column of the matching samples in the Patients view, next to each other", () => {
      const html = table(patients([field("age"), field("sex")], patientRows))
      expect(stays(html, "thead")).toEqual(["left-0", "left-8", null, null])
      expect(stays(html, "tbody")).toEqual(["left-0", "left-8", null, null])
      // The second column starts at the width of the column of the checkboxes.
      expect(/<th\b[^>]*class="([^"]*)"/.exec(html)?.[1]).toContain("w-8")
    })

    it("have the column of the ids of the rows at its place among the chosen columns: the patient ids in the Patients view, and the sample ids in the Samples view", () => {
      const inPatients = table(patients([field("sex"), field("patientId"), field("sampleId")], [{ patientId: "P1", matchingSamples: 1, samples: 1, cells: [["male"], ["P1"], ["S1"]] }]))
      expect(stays(inPatients, "thead")).toEqual(["left-0", "left-8", null, "left-(--stays)", null])
      expect(stays(inPatients, "tbody")).toEqual(["left-0", "left-8", null, "left-(--stays)", null])
      const inSamples = table(samples([field("patientId"), field("sampleId"), field("sex")], [{ patientId: "P1", sampleId: "S1", cells: [["P1"], ["S1"], ["male"]] }]))
      expect(stays(inSamples, "thead")).toEqual(["left-0", null, "left-(--stays)", null])
      expect(stays(inSamples, "tbody")).toEqual(["left-0", null, "left-(--stays)", null])
      // The part that scrolls has the width of the columns before the ids.
      expect(inPatients).toMatch(/data-table-scroller="true"[^>]*style="[^"]*--stays:/)
    })

    it("is only the column of the checkboxes in the Samples view without the column of the sample ids", () => {
      const html = table(samples([field("age"), field("sex")], sampleRows))
      expect(stays(html, "thead")).toEqual(["left-0", null, null])
      expect(stays(html, "tbody")).toEqual(["left-0", null, null])
    })

    it("have a color of their own, so that the cells that scroll behind them are not in sight: the light color of the view in a selected row", () => {
      const cellsOf = (selected: readonly string[]): string[] => [...(/<tbody[^>]*><tr[^>]*>(.*?)<\/tr>/s.exec(table(patients([field("age")], patientRows), emptyState(), CONFIG, selected))?.[1] ?? "").matchAll(/<td\b[^>]*class="([^"]*)"/g)].map(([, classes = ""]) => classes)
      expect(cellsOf([]).slice(0, 2).map((classes) => classes.includes("bg-white"))).toEqual([true, true])
      expect(cellsOf(["P1"]).slice(0, 2).map((classes) => classes.includes("bg-view-tint"))).toEqual([true, true])
      expect(cellsOf(["P1"]).slice(0, 2).map((classes) => classes.includes("bg-white"))).toEqual([false, false])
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

  describe("the header of the column of the sort order", () => {
    const columns = [field("age"), BLOOD_TEST, FILEPATH]
    const sorted = (state: UrlState): string => table(samples(columns, []), state)

    it("has no arrow and no order for a table in the default order", () => {
      const html = sorted(emptyState())
      expect(html).not.toContain("aria-sort")
      expect(iconsIn(/<thead>.*<\/thead>/s.exec(html)?.[0] ?? "")).toEqual([])
    })

    it("has an arrow in the direction of the order, and tells the order to a reader who does not see the page, only in the header of the column of the order", () => {
      const ascending = sorted(withTable(emptyState(), "samples", { sort: { by: field("age"), descending: false } }))
      expect(ascending.match(/aria-sort="[a-z]+"/g)).toEqual(["aria-sort=\"ascending\""])
      expect(headerIcons(ascending, "Age")).toEqual(["arrow-up"])
      expect(headerIcons(ascending, "Blood test")).toEqual([])
      const descending = sorted(withTable(emptyState(), "samples", { sort: { by: BLOOD_TEST, descending: true } }))
      expect(descending.match(/aria-sort="[a-z]+"/g)).toEqual(["aria-sort=\"descending\""])
      expect(headerIcons(descending, "Blood test")).toEqual(["arrow-down"])
      expect(headerIcons(descending, "Age")).toEqual([])
    })

    it("is the header of the number of matching samples for that order in the Patients view", () => {
      const html = table(patients([field("age")], []), withTable(emptyState(), "patients", { sort: { by: { kind: "matchingSamples" }, descending: false } }))
      expect(headerIcons(html, "Samples")).toEqual(["arrow-up"])
      expect(headerIcons(html, "Age")).toEqual([])
    })

    it("does not show the sort order of the other view", () => {
      const html = table(patients([field("age")], []), withTable(emptyState(), "samples", { sort: { by: field("age"), descending: true } }))
      expect(html).not.toContain("aria-sort")
      expect(headerIcons(html, "Age")).toEqual([])
    })

    it("has no link, because a person changes the sort order with the list above the table", () => {
      const html = sorted(withTable(emptyState(), "samples", { sort: { by: field("age"), descending: false } }))
      expect(linksIn(/<thead>.*<\/thead>/s.exec(html)?.[0] ?? "")).toEqual([])
    })
  })

  describe("the cells of the checkboxes", () => {
    const html = (): string => table(patients([field("age")], [{ patientId: "P1", matchingSamples: 1, samples: 2, cells: [[30]] }]))
    const classesOf = (part: string, tag: string): string[] => (new RegExp(`<${tag}\\b[^>]*class="([^"]*)"`).exec(part)?.[1] ?? "").split(" ")

    it("are filled by the button, so that a press anywhere in the cell changes the choice", () => {
      for (const [part, cell, edge] of [[/<thead>.*<\/thead>/s.exec(html())?.[0] ?? "", "th", "items-end"], [/<tbody\b.*<\/tbody>/s.exec(html())?.[0] ?? "", "td", "items-start"]] as const) {
        expect(classesOf(part, cell)).toContain("p-0")
        expect(classesOf(part, "button")).toEqual(expect.arrayContaining(["absolute", "inset-0", edge]))
      }
    })

    it("have a title only in the header, which tells what the checkbox of the header selects", () => {
      expect(html()).toContain("title=\"Select the patients of this page\"")
      expect(table(samples([field("age")], [{ patientId: "P1", sampleId: "S1", cells: [[1]] }]))).toContain("title=\"Select the samples of this page\"")
      expect(/<tbody\b.*<\/tbody>/s.exec(html())?.[0]).not.toContain("title=\"Select")
    })
  })

  it("marks the cells of the header that always stay, the cell that stays after the table scrolls to it, and no other cell", () => {
    const marked = (markup: string): (string | null)[] => [...markup.matchAll(/<th\b([^>]*)>/g)].map(([, attributes = ""]) => /data-stays="([^"]*)"/.exec(attributes)?.[1] ?? null)
    expect(marked(table(patients([field("patientId"), field("age")], [{ patientId: "P1", matchingSamples: 1, samples: 1, cells: [["P1"], [3]] }])))).toEqual(["always", "always", "after", null])
    expect(marked(table(samples([field("sampleId"), field("age")], [{ patientId: "P1", sampleId: "S1", cells: [["S1"], [3]] }])))).toEqual(["always", "after", null])
  })

  it("has the kind of row of the view as the name of the table", () => {
    expect(table(patients([field("age")], []))).toContain("<table aria-label=\"Patients\"")
    expect(table(samples([field("age")], []))).toContain("<table aria-label=\"Samples\"")
  })

  it("scrolls in a part that holds the cells outside the flow, and that keeps a focused control clear of the parts that stay", () => {
    const part = /<div[^>]*data-table-scroller[^>]*>/.exec(table(samples([field("age")], [])))?.[0] ?? ""
    expect(part).toMatch(/class="relative /)
    expect(part).toMatch(/style="[^"]*scroll-padding-top:[^"]*scroll-padding-left:/)
  })

  it("gives the cell of an id the height of line of the other cells", () => {
    const classes = [.../<tbody\b.*<\/tbody>/s.exec(table(samples([field("sampleId"), field("age")], [{ patientId: "P1", sampleId: "S1", cells: [["S1"], [3]] }])))?.[0].matchAll(/<td class="([^"]*)"/g) ?? []].map(([, value = ""]) => value.split(" ").includes("leading-5"))
    expect(classes).toEqual([false, true, false])
  })

  it("gives the number of matching samples of a patient a width of two digits", () => {
    const html = table(patients([field("age")], [{ patientId: "P1", matchingSamples: 1, samples: 12, cells: [[30]] }]))
    expect(html).toMatch(/<b class="[^"]*inline-block min-w-\[2ch\] text-right[^"]*">1<\/b>/)
  })
})

describe("addedColumns", () => {
  it("has the places of the columns that the table did not have before, in the order of the table", () => {
    expect(addedColumns(["a", "c"], ["a", "b", "c", "d"])).toEqual([1, 3])
  })

  it("has no place for a table that had no columns before, which is the first render", () => {
    expect(addedColumns(null, ["a", "b"])).toEqual([])
  })

  it("has every place for a table that had an empty list of columns before", () => {
    expect(addedColumns([], ["a", "b"])).toEqual([0, 1])
  })

  it("has no place for removed columns and for columns in another order", () => {
    expect(addedColumns(["a", "b", "c"], ["c", "a"])).toEqual([])
    expect(addedColumns(["a"], [])).toEqual([])
  })
})
