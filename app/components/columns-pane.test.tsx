import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { exampleConfig } from "~/data-files/_config"
import type { Config } from "~/data-files/config"
import { defaultColumns, type MetaFields } from "~/search/columns"
import type { Column, View } from "~/search/conditions"

import { checkButtonsIn, groupOf, textOf, togglesIn } from "./_render"
import { ColumnsPane } from "./columns-pane"

const CONFIG = exampleConfig()
const META_FIELDS: MetaFields = [
  { dataType: "16sSequencing", keys: ["filepath", "library"] },
  { dataType: "bloodTest", keys: ["IgE"] },
]

const field = (id: string): Column => ({ kind: "field", field: id })
const available = (dataType: string): Column => ({ kind: "availability", dataType })
const meta = (dataType: string, key: string): Column => ({ kind: "meta", dataType, key })
const SEQUENCING = [available("16sSequencing"), meta("16sSequencing", "filepath"), meta("16sSequencing", "library")]

function pane(chosen: readonly Column[], options: { view?: View, config?: Config, metaFields?: MetaFields, refused?: boolean } = {}): string {
  const { view = "samples", config = CONFIG, metaFields = META_FIELDS, refused = false } = options
  return renderToStaticMarkup(<ColumnsPane view={view} config={config} metaFields={metaFields} chosen={chosen} refused={refused} onChoose={() => undefined} />)
}

/** The checkboxes of the tree of the data types, each with its state. */
function tree(html: string): [string, string][] {
  return checkButtonsIn(groupOf(html, "Data types")).map((box) => [box.name, box.state])
}

/** The text of the tree of the data types. The pane has no element around the tree, so the text of the last section ends with the button after the tree. */
function treeText(html: string): string {
  return textOf(groupOf(html, "Data types")).replace(/ Reset the columns$/, "")
}

describe("ColumnsPane", () => {
  it("has a checkbox for each field except dataType, in the order of the config file, and on for a column of the table", () => {
    const boxes = checkButtonsIn(groupOf(pane([field("sex"), field("samplingDate"), available("bloodTest")]), "Fields"))
    expect(boxes).toEqual([
      { name: "Patient ID", text: "Patient ID", state: "off" },
      { name: "Sample ID", text: "Sample ID", state: "off" },
      { name: "Sex", text: "Sex", state: "on" },
      { name: "Age", text: "Age", state: "off" },
      { name: "Sampling date", text: "Sampling date", state: "on" },
    ])
  })

  it("has the field sampleId also in the Patients view, off for the default columns", () => {
    const patients = checkButtonsIn(groupOf(pane(defaultColumns(CONFIG, "patients"), { view: "patients" }), "Fields"))
    expect(patients.map((box) => [box.name, box.state])).toEqual([["Patient ID", "on"], ["Sample ID", "off"], ["Sex", "on"], ["Age", "on"], ["Sampling date", "on"]])
    const samples = checkButtonsIn(groupOf(pane(defaultColumns(CONFIG, "samples")), "Fields"))
    expect(samples.every((box) => box.state === "on")).toBe(true)
  })

  it("has the items at the top of the tree of the data types, closed and off, for a table without a column of a data type", () => {
    const html = pane(defaultColumns(CONFIG, "samples"))
    expect(togglesIn(html)).toEqual([{ text: "Microbiome", open: false }, { text: "Blood test", open: false }])
    expect(tree(html)).toEqual([["All columns of Microbiome", "off"], ["All columns of Blood test", "off"]])
    // The count of an item is the number of its columns in the table, of all its columns.
    expect(treeText(html)).toBe("Data types ▶ Microbiome 0 of 4 ▶ Blood test 0 of 2")
  })

  it("opens an item with only a part of its columns in the table, and marks the item as mixed, down to the data type", () => {
    const html = pane([field("sex"), meta("16sSequencing", "library")])
    expect(togglesIn(html)).toEqual([
      { text: "Microbiome", open: true },
      { text: "16S Sequencing", open: true },
      { text: "Metagenome Sequencing", open: false },
      { text: "Blood test", open: false },
    ])
    expect(tree(html)).toEqual([
      ["All columns of Microbiome", "mixed"],
      ["All columns of 16S Sequencing", "mixed"],
      ["16S Sequencing: Data availability", "off"],
      ["16S Sequencing: filepath", "off"],
      ["16S Sequencing: library", "on"],
      ["All columns of Metagenome Sequencing", "off"],
      ["All columns of Blood test", "off"],
    ])
    expect(treeText(html)).toBe("Data types ▼ Microbiome 1 of 4 ▼ 16S Sequencing 1 of 3 Data availability filepath library ▶ Metagenome Sequencing 0 of 1 ▶ Blood test 0 of 2")
  })

  it("keeps an item with all its columns in the table closed, and marks the item as on", () => {
    const html = pane([...SEQUENCING, available("metagenomeSequencing"), available("bloodTest")])
    expect(togglesIn(html)).toEqual([{ text: "Microbiome", open: false }, { text: "Blood test", open: true }])
    expect(tree(html)).toEqual([
      ["All columns of Microbiome", "on"],
      ["All columns of Blood test", "mixed"],
      ["Blood test: Data availability", "on"],
      ["Blood test: IgE", "off"],
    ])
    expect(treeText(html)).toBe("Data types ▶ Microbiome 4 of 4 ▼ Blood test 1 of 2 Data availability IgE")
  })

  it("opens a group with a data type that is on and a data type that is off, and keeps the two data types closed", () => {
    const html = pane(SEQUENCING)
    expect(togglesIn(html)).toEqual([
      { text: "Microbiome", open: true },
      { text: "16S Sequencing", open: false },
      { text: "Metagenome Sequencing", open: false },
      { text: "Blood test", open: false },
    ])
    expect(tree(html)).toEqual([
      ["All columns of Microbiome", "mixed"],
      ["All columns of 16S Sequencing", "on"],
      ["All columns of Metagenome Sequencing", "off"],
      ["All columns of Blood test", "off"],
    ])
  })

  it("has only the data availability column for a data type without a meta field", () => {
    const html = pane([available("16sSequencing")], { metaFields: [{ dataType: "bloodTest", keys: ["IgE"] }] })
    // The data type 16S Sequencing has one column, which is in the table, so the data type is on and closed.
    expect(tree(html)).toEqual([
      ["All columns of Microbiome", "mixed"],
      ["All columns of 16S Sequencing", "on"],
      ["All columns of Metagenome Sequencing", "off"],
      ["All columns of Blood test", "off"],
    ])
    expect(treeText(html)).toBe("Data types ▼ Microbiome 1 of 2 ▶ 16S Sequencing 1 of 1 ▶ Metagenome Sequencing 0 of 1 ▶ Blood test 0 of 2")
  })

  it("names the columns of a data type with the name of the config file for the data availability, and with the id for an empty label", () => {
    const config: Config = {
      filter: { fields: [{ id: "sex", label: "", type: "string" }] },
      selector: {
        dataAvailabilityLabel: "Available",
        dataType: [{ id: "group", label: "", child: [{ id: "bloodTest", label: "" }] }],
      },
    }
    const html = pane([meta("bloodTest", "")], { config, metaFields: [{ dataType: "bloodTest", keys: ["", "IgE (IU/mL)"] }] })
    expect(checkButtonsIn(groupOf(html, "Fields"))).toEqual([{ name: "sex", text: "sex", state: "off" }])
    expect(togglesIn(html)).toEqual([{ text: "group", open: true }, { text: "bloodTest", open: true }])
    expect(checkButtonsIn(groupOf(html, "Data types"))).toEqual([
      { name: "All columns of group", text: "", state: "mixed" },
      { name: "All columns of bloodTest", text: "", state: "mixed" },
      { name: "bloodTest: Available", text: "Available", state: "off" },
      { name: "bloodTest: (empty text)", text: "(empty text)", state: "on" },
      { name: "bloodTest: IgE (IU/mL)", text: "IgE (IU/mL)", state: "off" },
    ])
  })

  it("names the data availability column for a config file with an empty name", () => {
    const config: Config = { ...CONFIG, selector: { ...CONFIG.selector, dataAvailabilityLabel: "" } }
    const html = pane([meta("bloodTest", "IgE")], { config })
    expect(tree(html)).toContainEqual(["Blood test: Data availability", "off"])
  })

  it("has no checkbox and no count for a group without a data type", () => {
    const config: Config = { ...CONFIG, selector: { ...CONFIG.selector, dataType: [{ id: "empty", label: "Empty", child: [] }, { id: "bloodTest", label: "Blood test" }] } }
    const html = pane([], { config })
    expect(tree(html)).toEqual([["All columns of Blood test", "off"]])
    expect(treeText(html)).toBe("Data types ▶ Empty ▶ Blood test 0 of 2")
  })

  it("shows a text of a column with a character of HTML as text, and has the whole text in the title", () => {
    const html = pane([meta("bloodTest", "<b>&\"")], { metaFields: [{ dataType: "bloodTest", keys: ["<b>&\"", "x"] }] })
    expect(checkButtonsIn(html).find((box) => box.state === "on")).toEqual({ name: "Blood test: <b>&\"", text: "<b>&\"", state: "on" })
    expect(html).toContain("title=\"&lt;b&gt;&amp;&quot;\"")
    expect(html).not.toContain("<b>")
  })

  it("offers to reset the columns only for columns that are not the default columns of the view", () => {
    const reset = (html: string): boolean => /<button[^>]*>Reset the columns<\/button>/.test(html)
    expect(reset(pane(defaultColumns(CONFIG, "samples")))).toBe(false)
    expect(reset(pane(defaultColumns(CONFIG, "patients"), { view: "patients" }))).toBe(false)
    expect(reset(pane(defaultColumns(CONFIG, "patients")))).toBe(true)
    expect(reset(pane([...defaultColumns(CONFIG, "samples"), available("bloodTest")]))).toBe(true)
    expect(reset(pane([]))).toBe(true)
  })

  it("tells that the browser did not store the columns only after the browser refused a change", () => {
    expect(pane([], { refused: true })).toContain("role=\"alert\"")
    expect(textOf(pane([], { refused: true }))).toContain("The browser did not store the columns, so the columns did not change.")
    expect(pane([])).not.toContain("role=\"alert\"")
  })
})
