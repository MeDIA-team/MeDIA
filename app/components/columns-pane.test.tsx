import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { exampleConfig } from "~/data-files/_config"
import type { Config } from "~/data-files/config"
import { allColumns, defaultColumns, type MetaFields } from "~/search/columns"
import type { Column, View } from "~/search/conditions"

import { buttonsIn, checkButtonsIn, groupOf, headingLineOf, textOf, togglesIn } from "./_render"
import { ColumnsPane } from "./columns-pane"
import { TreeMark } from "./tree-mark"

const CONFIG = exampleConfig()
const META_FIELDS: MetaFields = [
  { dataType: "16sSequencing", keys: ["filepath", "library"] },
  { dataType: "bloodTest", keys: ["IgE"] },
]

const field = (id: string): Column => ({ kind: "field", field: id })
const available = (dataType: string): Column => ({ kind: "availability", dataType })
const meta = (dataType: string, key: string): Column => ({ kind: "meta", dataType, key })

function pane(chosen: readonly Column[], options: { id?: string, view?: View, config?: Config, metaFields?: MetaFields, refused?: boolean } = {}): string {
  const { id, view = "samples", config = CONFIG, metaFields = META_FIELDS, refused = false } = options
  return renderToStaticMarkup(<ColumnsPane id={id} view={view} config={config} metaFields={metaFields} chosen={chosen} refused={refused} onChoose={() => undefined} />)
}

/** The checkboxes of a section of the pane, each with its state. */
function boxes(html: string, section: string): [string, string][] {
  return checkButtonsIn(groupOf(html, section)).map((box) => [box.name, box.state])
}

/** The text of a section of the pane. The pane has no element around a section, so the text of the last section ends with the button after the section. */
function sectionText(html: string, section: string): string {
  return textOf(groupOf(html, section)).replace(/ Reset the columns$/, "")
}

/** For each button that opens and closes an item: whether the item is open, and whether the mark of the button is the mark of an open item or of a closed item. */
function marksIn(html: string): [boolean, string][] {
  const open = renderToStaticMarkup(<TreeMark open />)
  const closed = renderToStaticMarkup(<TreeMark open={false} />)
  return [...html.matchAll(/<button\b[^>]*aria-expanded="(true|false)"[^>]*>(.*?)<\/button>/gs)].map(([, expanded, content]) => [expanded === "true", content === open ? "open" : content === closed ? "closed" : "other"])
}

/** The names of the sections of the pane, in the order of the pane. */
function sections(html: string): string[] {
  return [...html.matchAll(/<h3[^>]*>(.*?)<\/h3>/g)].map(([, name = ""]) => textOf(name))
}

describe("ColumnsPane", () => {
  it("has a section for the fields, for the data availability, and for the meta fields", () => {
    expect(sections(pane([]))).toEqual(["Fields", "Data availability", "Meta fields"])
  })

  it("has a checkbox for each field except dataType, in the order of the config file, and on for a column of the table", () => {
    expect(checkButtonsIn(groupOf(pane([field("sex"), field("samplingDate"), available("bloodTest")]), "Fields"))).toEqual([
      { name: "Patient ID", text: "Patient ID", state: "off" },
      { name: "Sample ID", text: "Sample ID", state: "off" },
      { name: "Sex", text: "Sex", state: "on" },
      { name: "Age", text: "Age", state: "off" },
      { name: "Sampling date", text: "Sampling date", state: "on" },
    ])
  })

  it("has the field sampleId also in the Patients view, off for the default columns", () => {
    expect(boxes(pane(defaultColumns(CONFIG, "patients"), { view: "patients" }), "Fields")).toEqual([["Patient ID", "on"], ["Sample ID", "off"], ["Sex", "on"], ["Age", "on"], ["Sampling date", "on"]])
    expect(boxes(pane(defaultColumns(CONFIG, "samples")), "Fields").every(([, state]) => state === "on")).toBe(true)
  })

  describe("the tree of the data availability", () => {
    it("has a checkbox for each data type, and the groups are closed and off for a table without a column of a data type", () => {
      const html = pane(defaultColumns(CONFIG, "samples"))
      expect(togglesIn(groupOf(html, "Data availability"))).toEqual([{ text: "Microbiome", open: false }])
      // A data type outside a group is a checkbox at the top of the tree.
      expect(checkButtonsIn(groupOf(html, "Data availability"))).toEqual([
        { name: "Data availability of Microbiome", text: "", state: "off" },
        { name: "Blood test: Data availability", text: "Blood test", state: "off" },
      ])
      // The count of a group is the number of its data types in the table, of all its data types.
      expect(sectionText(html, "Data availability")).toBe("Data availability Available Not available Microbiome 0 of 2 Blood test")
    })

    it("has the button that opens a group before the checkbox and the name of the group, and the checkbox of a data type outside a group after the empty place of such a button", () => {
      const html = groupOf(pane(defaultColumns(CONFIG, "samples")), "Data availability")
      const [group = "", outside = ""] = [...html.matchAll(/<li\b[^>]*>(.*?)<\/li>/gs)].map(([, item = ""]) => item)
      const places = ["aria-expanded=", "role=\"checkbox\"", ">Microbiome<"].map((part) => group.indexOf(part))
      expect(places.every((place) => place >= 0)).toBe(true)
      expect(places).toEqual([...places].sort((a, b) => a - b))
      // The name is not a button, so that a reader who does not see the page meets one button for the group.
      expect(togglesIn(group)).toHaveLength(1)
      expect(outside).toMatch(/^<span class="[^"]*"><\/span><button\b[^>]*role="checkbox"/)
      // A field is not in a tree, so its checkbox is the first part of the line.
      const fields = [...groupOf(pane([]), "Fields").matchAll(/<li\b[^>]*>(.*?)<\/li>/gs)].map(([, item = ""]) => item)
      expect(fields).toHaveLength(5)
      expect(fields.every((item) => item.startsWith("<button"))).toBe(true)
    })

    it("opens a group with only a part of its data types in the table, and marks the group as mixed", () => {
      const html = pane([field("sex"), available("metagenomeSequencing"), meta("16sSequencing", "filepath")])
      expect(togglesIn(groupOf(html, "Data availability"))).toEqual([{ text: "Microbiome", open: true }])
      expect(boxes(html, "Data availability")).toEqual([
        ["Data availability of Microbiome", "mixed"],
        ["16S Sequencing: Data availability", "off"],
        ["Metagenome Sequencing: Data availability", "on"],
        ["Blood test: Data availability", "off"],
      ])
      expect(sectionText(html, "Data availability")).toBe("Data availability Available Not available Microbiome 1 of 2 16S Sequencing Metagenome Sequencing Blood test")
    })

    it("keeps a group with all its data types in the table closed, and marks the group as on, without the meta fields", () => {
      const html = pane([available("16sSequencing"), available("metagenomeSequencing"), available("bloodTest")])
      expect(togglesIn(groupOf(html, "Data availability"))).toEqual([{ text: "Microbiome", open: false }])
      expect(boxes(html, "Data availability")).toEqual([["Data availability of Microbiome", "on"], ["Blood test: Data availability", "on"]])
      expect(sectionText(html, "Data availability")).toBe("Data availability Available Not available Microbiome 2 of 2 Blood test")
      // The meta fields of the data types are not in the table, so the other tree is off.
      expect(boxes(html, "Meta fields")).toEqual([["Meta fields of Microbiome", "off"], ["Meta fields of Blood test", "off"]])
    })

    it("has a group in a group, and no group without a data type", () => {
      const config: Config = {
        ...CONFIG,
        selector: {
          ...CONFIG.selector,
          dataType: [
            { id: "empty", label: "Empty", child: [] },
            { id: "outer", label: "Outer", child: [{ id: "inner", label: "Inner", child: [{ id: "bloodTest", label: "Blood test" }] }, { id: "16sSequencing", label: "16S Sequencing" }] },
          ],
        },
      }
      const html = pane([available("bloodTest")], { config })
      expect(togglesIn(groupOf(html, "Data availability"))).toEqual([{ text: "Outer", open: true }, { text: "Inner", open: false }])
      expect(boxes(html, "Data availability")).toEqual([
        ["Data availability of Outer", "mixed"],
        ["Data availability of Inner", "on"],
        ["16S Sequencing: Data availability", "off"],
      ])
      expect(sectionText(html, "Data availability")).toBe("Data availability Available Not available Outer 1 of 2 Inner 1 of 1 16S Sequencing")
      expect(html).not.toContain("Empty")
    })

    it("has the name of the config file, and a name for a config file with an empty name", () => {
      const named: Config = { ...CONFIG, selector: { ...CONFIG.selector, dataAvailabilityLabel: "Available" } }
      expect(sections(pane([], { config: named }))).toEqual(["Fields", "Available", "Meta fields"])
      expect(boxes(pane([], { config: named }), "Available")).toEqual([["Available of Microbiome", "off"], ["Blood test: Available", "off"]])
      const unnamed: Config = { ...CONFIG, selector: { ...CONFIG.selector, dataAvailabilityLabel: "" } }
      expect(sections(pane([], { config: unnamed }))).toEqual(["Fields", "Data availability", "Meta fields"])
      expect(boxes(pane([], { config: unnamed }), "Data availability")).toEqual([["Data availability of Microbiome", "off"], ["Blood test: Data availability", "off"]])
    })

    it("is not in the pane of a config file without a data type", () => {
      const config: Config = { ...CONFIG, selector: { ...CONFIG.selector, dataType: [{ id: "empty", label: "Empty", child: [] }] } }
      expect(sections(pane([], { config, metaFields: [] }))).toEqual(["Fields"])
    })
  })

  describe("the tree of the meta fields", () => {
    it("has only the groups and the data types with a meta field, closed and off for a table without a meta field", () => {
      const html = pane([available("16sSequencing"), available("bloodTest")])
      expect(togglesIn(groupOf(html, "Meta fields"))).toEqual([{ text: "Microbiome", open: false }, { text: "Blood test", open: false }])
      expect(boxes(html, "Meta fields")).toEqual([["Meta fields of Microbiome", "off"], ["Meta fields of Blood test", "off"]])
      // The count of an item is the number of its meta fields in the table, of all its meta fields.
      expect(sectionText(html, "Meta fields")).toBe("Meta fields Microbiome 0 of 2 Blood test 0 of 1")
    })

    it("opens an item with only a part of its meta fields in the table, down to the data type, and marks the items as mixed", () => {
      const html = pane([field("sex"), meta("16sSequencing", "library")])
      expect(togglesIn(groupOf(html, "Meta fields"))).toEqual([
        { text: "Microbiome", open: true },
        { text: "16S Sequencing", open: true },
        { text: "Blood test", open: false },
      ])
      expect(checkButtonsIn(groupOf(html, "Meta fields"))).toEqual([
        { name: "Meta fields of Microbiome", text: "", state: "mixed" },
        { name: "Meta fields of 16S Sequencing", text: "", state: "mixed" },
        { name: "16S Sequencing: filepath", text: "filepath", state: "off" },
        { name: "16S Sequencing: library", text: "library", state: "on" },
        { name: "Meta fields of Blood test", text: "", state: "off" },
      ])
      // The data type Metagenome Sequencing has no meta field, so the tree does not show the data type.
      expect(sectionText(html, "Meta fields")).toBe("Meta fields Microbiome 1 of 2 16S Sequencing 1 of 2 filepath library Blood test 0 of 1")
      // The mark of each item tells whether the item is open.
      expect(marksIn(groupOf(html, "Meta fields"))).toEqual([[true, "open"], [true, "open"], [false, "closed"]])
      // A meta field in the table does not change the tree of the data availability.
      expect(boxes(html, "Data availability")).toEqual([["Data availability of Microbiome", "off"], ["Blood test: Data availability", "off"]])
    })

    it("keeps an item with all its meta fields in the table closed, and marks the item as on", () => {
      const html = pane([meta("16sSequencing", "filepath"), meta("16sSequencing", "library")])
      expect(togglesIn(groupOf(html, "Meta fields"))).toEqual([{ text: "Microbiome", open: false }, { text: "Blood test", open: false }])
      expect(boxes(html, "Meta fields")).toEqual([["Meta fields of Microbiome", "on"], ["Meta fields of Blood test", "off"]])
      expect(sectionText(html, "Meta fields")).toBe("Meta fields Microbiome 2 of 2 Blood test 0 of 1")
    })

    it("opens a group with a data type that is on and a data type that is off, and keeps the two data types closed", () => {
      const metaFields: MetaFields = [{ dataType: "16sSequencing", keys: ["filepath"] }, { dataType: "metagenomeSequencing", keys: ["filepath"] }]
      const html = pane([meta("16sSequencing", "filepath")], { metaFields })
      expect(togglesIn(groupOf(html, "Meta fields"))).toEqual([
        { text: "Microbiome", open: true },
        { text: "16S Sequencing", open: false },
        { text: "Metagenome Sequencing", open: false },
      ])
      expect(boxes(html, "Meta fields")).toEqual([
        ["Meta fields of Microbiome", "mixed"],
        ["Meta fields of 16S Sequencing", "on"],
        ["Meta fields of Metagenome Sequencing", "off"],
      ])
    })

    it("names an item with the id for an empty label, and a meta field with an empty name with a text", () => {
      const config: Config = {
        filter: { fields: [{ id: "sex", label: "", type: "string" }] },
        selector: { dataAvailabilityLabel: "Available", dataType: [{ id: "group", label: "", child: [{ id: "bloodTest", label: "" }] }] },
      }
      const html = pane([meta("bloodTest", "")], { config, metaFields: [{ dataType: "bloodTest", keys: ["", "IgE (IU/mL)"] }] })
      expect(checkButtonsIn(groupOf(html, "Fields"))).toEqual([{ name: "sex", text: "sex", state: "off" }])
      expect(checkButtonsIn(groupOf(html, "Available"))).toEqual([
        { name: "Available of group", text: "", state: "off" },
      ])
      expect(togglesIn(groupOf(html, "Meta fields"))).toEqual([{ text: "group", open: true }, { text: "bloodTest", open: true }])
      expect(checkButtonsIn(groupOf(html, "Meta fields"))).toEqual([
        { name: "Meta fields of group", text: "", state: "mixed" },
        { name: "Meta fields of bloodTest", text: "", state: "mixed" },
        { name: "bloodTest: (empty text)", text: "(empty text)", state: "on" },
        { name: "bloodTest: IgE (IU/mL)", text: "IgE (IU/mL)", state: "off" },
      ])
    })

    it("shows the name of a meta field with a character of HTML as text, and continues the name on the next line in place of cutting it", () => {
      const html = pane([meta("bloodTest", "<b>&\"")], { metaFields: [{ dataType: "bloodTest", keys: ["<b>&\"", "x"] }] })
      expect(checkButtonsIn(html).find((box) => box.state === "on")).toEqual({ name: "Blood test: <b>&\"", text: "<b>&\"", state: "on" })
      expect(html).toContain("[overflow-wrap:anywhere]\">&lt;b&gt;&amp;&quot;</span>")
      expect(html).not.toContain("truncate")
      expect(html).not.toContain("title=\"&lt;b")
      expect(html).not.toContain("<b>")
    })

    it("is not in the pane of data without a meta field", () => {
      expect(sections(pane([], { metaFields: [] }))).toEqual(["Fields", "Data availability"])
    })
  })

  describe("the buttons that open and close every item of a tree", () => {
    const names = (html: string, section: string): string[] => buttonsIn(headingLineOf(groupOf(html, section))).map((button) => button.text)

    it("are in the line of the name of each tree, after the name, with the name of the tree in their names", () => {
      const html = pane([])
      expect(names(html, "Data availability")).toEqual(["Open all items of Data availability", "Close all items of Data availability"])
      expect(names(html, "Meta fields")).toEqual(["Open all items of Meta fields", "Close all items of Meta fields"])
      expect(buttonsIn(headingLineOf(groupOf(html, "Meta fields"))).map((button) => button.icons)).toEqual([["list-chevrons-up-down"], ["list-chevrons-down-up"]])
      const line = headingLineOf(groupOf(html, "Meta fields"))
      expect(line.indexOf("</h3>")).toBeLessThan(line.indexOf("<button"))
    })

    it("are not in the section of the fields, which is a list and not a tree", () => {
      expect(names(pane([]), "Fields")).toEqual([])
    })

    it("are not in the tree of the data availability of a config file without a group, and are in the tree of the meta fields, whose data types a person opens", () => {
      const config: Config = { ...CONFIG, selector: { ...CONFIG.selector, dataType: [{ id: "16sSequencing", label: "16S" }, { id: "bloodTest", label: "Blood test" }] } }
      const html = pane([], { config })
      expect(names(html, "Data availability")).toEqual([])
      expect(names(html, "Meta fields")).toEqual(["Open all items of Meta fields", "Close all items of Meta fields"])
    })

    it("have the name of the data availability columns of the config file", () => {
      const config: Config = { ...CONFIG, selector: { ...CONFIG.selector, dataAvailabilityLabel: "Available" } }
      expect(names(pane([], { config }), "Available")).toEqual(["Open all items of Available", "Close all items of Available"])
    })
  })

  it("has the number of columns of the table among all columns of the data in the line of its title", () => {
    const title = (html: string): string => textOf(/<aside[^>]*><div[^>]*>(.*?)<\/div><div class="flex-none/s.exec(html)?.[1] ?? "")
    const all = allColumns(CONFIG, META_FIELDS).length
    expect(all).toBeGreaterThan(defaultColumns(CONFIG, "samples").length)
    expect(title(pane(defaultColumns(CONFIG, "samples")))).toBe(`Columns ${String(defaultColumns(CONFIG, "samples").length)} of ${String(all)}`)
    expect(title(pane([]))).toBe(`Columns 0 of ${String(all)}`)
    expect(title(pane(allColumns(CONFIG, META_FIELDS)))).toBe(`Columns ${String(all)} of ${String(all)}`)
  })

  it("offers to reset the columns only for columns that are not the default columns of the view", () => {
    const reset = (html: string): boolean => buttonsIn(html).some((button) => button.text === "Reset the columns")
    expect(reset(pane(defaultColumns(CONFIG, "samples")))).toBe(false)
    expect(reset(pane(defaultColumns(CONFIG, "patients"), { view: "patients" }))).toBe(false)
    expect(reset(pane(defaultColumns(CONFIG, "patients")))).toBe(true)
    expect(reset(pane([...defaultColumns(CONFIG, "samples"), available("bloodTest")]))).toBe(true)
    expect(reset(pane([]))).toBe(true)
  })

  it("tells that the browser did not store the columns, and what to do, only after the browser refused a change", () => {
    const html = pane([], { refused: true })
    expect([...html.matchAll(/<p[^>]*role="alert"[^>]*>(.*?)<\/p>/g)].map(([, text = ""]) => textOf(text))).toEqual(["The browser did not store the columns, so the columns did not change. Allow this site to store data in the browser, or choose fewer columns."])
    expect(pane([])).not.toContain("role=\"alert\"")
  })

  it("tells first that the table and the TSV file have the columns, and in the Patients view also that a row has the values of every sample of the patient", () => {
    const first = (view: View): string => textOf(/data-pane-scroller="true"[^>]*><div><p\b[^>]*>(.*?)<\/p>/s.exec(pane([], { view }))?.[1] ?? "")
    expect(first("samples")).toBe("The table and the TSV file have these columns.")
    expect(first("patients")).toBe("The table and the TSV file have these columns. A row has the values of all samples of the patient, not only of the matching samples.")
  })

  it("has an input that finds a column below the title, before the part that scrolls, with an empty status and every section", () => {
    const html = pane([])
    const input = /<input\b[^>]*>/.exec(html)
    expect(input?.[0]).toMatch(/type="search".*aria-label="Find a column"/)
    expect(input?.index).toBeGreaterThan(html.indexOf("</h2>"))
    expect(input?.index).toBeLessThan(html.indexOf("data-pane-scroller"))
    // The status is in the page from the start, because a reader may not hear a status that enters the page together with its text.
    expect(html).toMatch(/<p role="status"[^>]*><\/p>/)
    expect(html).not.toContain(" hidden=\"\"")
  })

  it("tells the two marks of a data availability column at the start of the section of the data availability", () => {
    const html = groupOf(pane([]), "Data availability")
    expect(textOf(/<p\b[^>]*>(.*?)<\/p>/s.exec(html)?.[1] ?? "")).toBe("Available Not available")
    expect(html.indexOf("<p")).toBeLessThan(html.indexOf("<ul"))
    expect(groupOf(pane([]), "Fields")).not.toContain("Not available")
  })

  it("has a darker count for an item with a column in the table than for an item without a column", () => {
    const counts = (chosen: readonly Column[]): [string, string[]][] => [...groupOf(pane(chosen), "Meta fields").matchAll(/<span class="([^"]*)">(\d+ of \d+)<\/span>/g)].map(([, classes = "", text = ""]) => [text, classes.split(" ").filter((name) => name === "text-gray-500" || name === "text-gray-800" || name === "font-semibold")])
    expect(counts([meta("16sSequencing", "library")])).toContainEqual(["1 of 2", ["font-semibold", "text-gray-800"]])
    expect(counts([meta("16sSequencing", "library")])).toContainEqual(["0 of 1", ["text-gray-500"]])
  })

  it("has the id for a control that moves the focus to the pane, and the pane and its title can get the focus", () => {
    const html = pane([], { id: "the-columns" })
    expect(html).toMatch(/^<aside id="the-columns" tabindex="-1"/)
    expect(html).toMatch(/<h2 id="[^"]*" tabindex="-1"/)
  })
})
