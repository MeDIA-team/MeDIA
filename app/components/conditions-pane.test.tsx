import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { exampleConfig } from "~/data-files/_config"
import type { Config } from "~/data-files/config"
import type { View } from "~/search/conditions"
import { readState, type UrlState } from "~/search/state"
import type { FieldCounts, ValueCounts } from "~/search/view.server"

import { buttonsIn, checkboxesIn, chipTextsIn, groupOf, headingLineOf, hrefOfLabel, hrefOfLink, linksIn, radiosIn, render, textOf } from "./_render"
import { ConditionsPane, FIRST_VALUES, otherConditionsText } from "./conditions-pane"
import { TreeMark } from "./tree-mark"

const CONFIG = exampleConfig()

const SEX: FieldCounts = { field: "sex", values: [{ value: "female", count: 1234 }, { value: "male", count: 0 }], selected: [], noValue: 5 }
const VALUE_COUNTS: ValueCounts = {
  dataTypes: [{ id: "16sSequencing", count: 3 }, { id: "metagenomeSequencing", count: 0 }, { id: "bloodTest", count: 4321 }],
  fields: [
    { field: "patientId", values: null, selected: [], noValue: null },
    { field: "sampleId", values: ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"].map((value) => ({ value, count: 1 })), selected: [], noValue: null },
    SEX,
  ],
}

function stateOf(query: string, config: Config = CONFIG): UrlState {
  const read = readState(config, [], new URLSearchParams(query))
  if (!read.ok) throw new Error(read.problems.join("\n"))
  return read.state
}

/** The counts with other counts of one field. */
function withField(counts: FieldCounts): ValueCounts {
  return { ...VALUE_COUNTS, fields: VALUE_COUNTS.fields.map((field) => (field.field === counts.field ? counts : field)) }
}

/** The date of today in the tests. */
const TODAY = "2026-12-30"

/** The counts of the result in the tests. */
const COUNTS = { patients: 12, samples: 34, allPatients: 56, allSamples: 78 }

/** The text of the button that exports every matching row, in the tests. */
const EXPORT = "Export the matching rows"

const SENTENCE = "12 of 56 patients and 34 of 78 samples match the conditions."

function pane(query = "", valueCounts: ValueCounts = VALUE_COUNTS, view: View = "samples", config: Config = CONFIG, selectedPatients = 0, today = TODAY): string {
  return render(<ConditionsPane view={view} config={config} state={stateOf(query, config)} counts={COUNTS} valueCounts={valueCounts} selectedPatients={selectedPatients} today={today} exportMatching={<button type="submit">{EXPORT}</button>} />, `/${view}`)
}

/** The HTML of the pane before its first section: the title, and the chips of the conditions. */
function topOf(html: string): string {
  return html.split(/(?=<div role="group" aria-labelledby=)/)[0] ?? ""
}

/** The HTML of the line of the title of the pane. */
function titleOf(html: string): string {
  return /<aside[^>]*><div[^>]*>(.*?)<\/div><div role="group" aria-label="Result"/s.exec(html)?.[1] ?? ""
}

/** The HTML of the part of the pane with the counts of the result, between the title and the part that scrolls. */
function resultOf(html: string): string {
  return /<div role="group" aria-label="Result"[^>]*>(.*?)<\/div><div class="relative/s.exec(html)?.[1] ?? ""
}

function headingsOf(html: string): string[] {
  return [...html.matchAll(/<h3[^>]*>(.*?)<\/h3>/g)].map(([, heading = ""]) => textOf(heading))
}

describe("ConditionsPane", () => {
  it("has the condition on data types first, and then the condition of each field in the order of the config file", () => {
    expect(headingsOf(pane("", VALUE_COUNTS, "patients"))).toEqual(["Data type", "Patient ID", "Sample ID", "Sex", "Age", "Sampling date"])
  })

  it("has the condition on the selected patients before the other conditions in the Samples view, and not in the Patients view, which does not have the condition", () => {
    expect(headingsOf(pane())).toEqual(["Selected patients", "Data type", "Patient ID", "Sample ID", "Sex", "Age", "Sampling date"])
    expect(headingsOf(pane("selected=1", VALUE_COUNTS, "patients", CONFIG, 5))).not.toContain("Selected patients")
    expect(pane("selected=1", VALUE_COUNTS, "patients", CONFIG, 5)).not.toContain("Only the samples of the selected patients")
  })

  it("has the id of a field or of a data type as the name if the label is empty", () => {
    const config: Config = {
      filter: { fields: [{ id: "patientId", label: "", type: "string" }, { id: "sampleId", label: "", type: "string" }, { id: "dataType", label: "", type: "string" }, { id: "age", label: "", type: "integer" }] },
      selector: { dataAvailabilityLabel: "", dataType: [{ id: "group", label: "", child: [{ id: "bloodTest", label: "" }] }] },
    }
    const html = pane("", { dataTypes: [{ id: "bloodTest", count: 1 }], fields: [{ field: "patientId", values: [], selected: [], noValue: null }] }, "samples", config)
    expect(headingsOf(html)).toEqual(["Selected patients", "dataType", "patientId", "age"])
    expect(textOf(/<summary[^>]*>(.*?)<\/summary>/.exec(html)?.[1] ?? "")).toBe("group")
    expect(checkboxesIn(groupOf(html, "dataType")).map((choice) => choice.text)).toEqual(["bloodTest"])
    expect(html).toContain("aria-label=\"age: from\"")
  })
})

describe("the counts of the result", () => {
  it("are below the title of the pane, with the patients first in both views, and the button that exports every matching row is below the counts", () => {
    for (const html of [pane(), pane("", VALUE_COUNTS, "patients"), pane("v.sex=male&min.age=20")]) {
      expect(textOf(resultOf(html))).toBe(`12 / 56 patients 34 / 78 samples ${SENTENCE} ${EXPORT}`)
    }
  })

  it("are not in the part of the pane that scrolls, so that they stay in sight, and the chips and the conditions are in that part", () => {
    const html = pane("v.sex=male")
    const scroller = html.indexOf("data-pane-scroller")
    expect(html.indexOf("aria-label=\"Result\"")).toBeGreaterThan(0)
    expect(html.indexOf("aria-label=\"Result\"")).toBeLessThan(scroller)
    expect(html.indexOf(EXPORT)).toBeLessThan(scroller)
    expect(html.indexOf("aria-label=\"Applied conditions\"")).toBeGreaterThan(scroller)
    expect(html.indexOf("Only the samples of the selected patients")).toBeGreaterThan(scroller)
  })
})

describe("the chips of the conditions", () => {
  it("are at the top of the pane, before the first section, one chip for each field with a condition", () => {
    const html = pane("v.sex=male&v.sex=female&min.age=20&dt=bloodTest&s.page=5")
    expect(chipTextsIn(topOf(html))).toEqual(["Data type: Blood test", "Sex: female, male", "Age: from 20"])
    expect(chipTextsIn(html)).toEqual(chipTextsIn(topOf(html)))
  })

  it("have a link that removes the condition of the chip, and that keeps the other conditions", () => {
    const html = pane("v.sex=male&min.age=20")
    expect(hrefOfLabel(html, "Remove the condition of Sex")).toBe("/samples?min.age=20")
    expect(hrefOfLabel(html, "Remove the condition of Age")).toBe("/samples?v.sex=male")
  })

  it("are not in the pane without a condition, and the pane then has no link that removes every condition and no number next to its title", () => {
    const html = pane("mode=any&s.page=2&s.sort=f%3Aage")
    expect(html).not.toContain("Applied conditions")
    expect(linksIn(topOf(html))).toEqual([])
    expect(textOf(topOf(html))).not.toContain("Applied")
    expect(textOf(titleOf(html))).toBe("Conditions")
  })

  it("have a name and the link that removes every condition in the line above them, and the link keeps the tables", () => {
    const html = pane("v.sex=male&dt=bloodTest&mode=any&s.sort=f%3Aage&p.page=5&s.size=100")
    expect(hrefOfLink(topOf(html), "Clear all")).toBe("/samples?mode=any&s.sort=f%3Aage&s.size=100")
    expect(textOf(topOf(html))).toBe(`Conditions 2 conditions 12 / 56 patients 34 / 78 samples ${SENTENCE} ${EXPORT} Applied conditions Clear all Data type Blood test Sex male`)
    expect(linksIn(titleOf(html))).toEqual([])
  })

  it("have their number next to the title of the pane, with the word for one condition or for more conditions", () => {
    expect(textOf(titleOf(pane("v.sex=male")))).toBe("Conditions 1 condition")
    expect(textOf(titleOf(pane("v.sex=male&v.sex=female&min.age=20&dt=bloodTest")))).toBe("Conditions 3 conditions")
    expect(textOf(titleOf(pane("selected=1", VALUE_COUNTS, "samples", CONFIG, 5)))).toBe("Conditions 1 condition")
  })

  it("show the condition on the selected patients in the Samples view, and the link that removes every condition also removes this condition", () => {
    const html = pane("v.sex=male&selected=1", VALUE_COUNTS, "samples", CONFIG, 5)
    expect(chipTextsIn(html)).toEqual(["Selected patients: 5", "Sex: male"])
    expect(hrefOfLabel(html, "Remove the condition of Selected patients")).toBe("/samples?v.sex=male")
    expect(hrefOfLink(topOf(html), "Clear all")).toBe("/samples")
    // The condition alone has a chip, so that a person sees why the view has only a part of the samples.
    expect(chipTextsIn(pane("selected=1", VALUE_COUNTS, "samples", CONFIG, 0))).toEqual(["Selected patients: 0"])
    expect(chipTextsIn(pane("selected=1", VALUE_COUNTS, "patients", CONFIG, 5))).toEqual([])
  })
})

describe("the condition on the selected patients", () => {
  const selected = (query: string, count: number): string => groupOf(pane(query, VALUE_COUNTS, "samples", CONFIG, count), "Selected patients")

  it("has one choice that makes the condition active, and that starts the table of the Samples view at the first page", () => {
    expect(checkboxesIn(selected("v.sex=male&s.page=3&p.page=2&s.size=10", 5))).toEqual([
      { text: "Only the samples of the selected patients", href: "/samples?v.sex=male&selected=1&p.page=2&s.size=10", checked: false, count: "" },
    ])
  })

  it("has the choice on for the active condition, with a link that removes only this condition", () => {
    expect(checkboxesIn(selected("v.sex=male&selected=1&s.page=3", 5))).toEqual([
      { text: "Only the samples of the selected patients", href: "/samples?v.sex=male", checked: true, count: "" },
    ])
  })

  it("has the number of selected patients next to its name, and not next to the choice, where a number is a count of samples", () => {
    const html = selected("", 1234)
    expect(textOf(html)).toBe("Selected patients 1,234 Only the samples of the selected patients")
    expect(html.indexOf("1,234")).toBeLessThan(html.indexOf("role=\"checkbox\""))
    expect(textOf(selected("", 0))).toBe("Selected patients 0 Only the samples of the selected patients No patient is selected. Select patients in the Patients view.")
  })

  describe("the number of samples that match the other conditions", () => {
    /** The text of the section after the choice. The result has 34 matching samples. */
    const note = (query: string, count = 5, samples: number | null = 40): string => {
      const html = render(<ConditionsPane view="samples" config={CONFIG} state={stateOf(query)} counts={COUNTS} valueCounts={VALUE_COUNTS} selectedPatients={count} samplesOfSelectedPatients={samples} today={TODAY} exportMatching={null} />, "/samples")
      return textOf(groupOf(html, "Selected patients")).split("Only the samples of the selected patients")[1]?.trim() ?? ""
    }

    it("is below the choice while the condition and another condition are active", () => {
      const text = "34 of 40 samples of the selected patients match the other conditions."
      expect(note("selected=1&v.sex=male")).toBe(text)
      expect(note("selected=1&min.age=3")).toBe(text)
      expect(note("selected=1&dt=bloodTest")).toBe(text)
    })

    it("is pale while the view waits for another result, because the number belongs to the result before", () => {
      const html = render(<ConditionsPane view="samples" config={CONFIG} state={stateOf("selected=1&v.sex=male")} counts={COUNTS} valueCounts={VALUE_COUNTS} selectedPatients={5} samplesOfSelectedPatients={40} today={TODAY} exportMatching={null} />, "/samples")
      expect(html).toMatch(/<p class="[^"]*group-aria-busy\/view:opacity-60[^"]*">34 of 40 samples/)
    })

    it("is not there without another condition, without the condition, without a selected patient, and for a result from before the condition", () => {
      expect(note("selected=1")).toBe("")
      expect(note("v.sex=male")).toBe("")
      expect(note("selected=1&v.sex=male", 0, 0)).toBe("No patient is selected. Select patients in the Patients view.")
      expect(note("selected=1&v.sex=male", 5, null)).toBe("")
    })

    it("has the words for one sample", () => {
      expect(otherConditionsText(1, 40)).toBe("1 of 40 samples of the selected patients matches the other conditions.")
      expect(otherConditionsText(0, 1)).toBe("0 of 1 sample of the selected patients match the other conditions.")
      expect(otherConditionsText(1234, 5678)).toBe("1,234 of 5,678 samples of the selected patients match the other conditions.")
    })
  })

  it("has the light color of the view only while the condition is active, so that a person does not miss the condition", () => {
    const tinted = (html: string): boolean => (/^<div role="group"[^>]*>/.exec(html)?.[0] ?? "").includes("bg-view-tint")
    expect(tinted(selected("selected=1", 5))).toBe(true)
    expect(tinted(selected("", 5))).toBe(false)
    expect(tinted(groupOf(pane("selected=1", VALUE_COUNTS, "samples", CONFIG, 5), "Sex"))).toBe(false)
  })

  it("offers the choice also without a selected patient, in gray like a choice that matches no row", () => {
    const gray = (html: string): boolean => /<a\b[^>]*role="checkbox".*?<span class="[^"]*text-gray-500[^"]*">Only the samples/s.test(html)
    expect(gray(selected("", 0))).toBe(true)
    expect(gray(selected("", 5))).toBe(false)
    // The active choice is not gray, so that a person sees the condition that gives no sample.
    expect(gray(selected("selected=1", 0))).toBe(false)
  })

  it("tells where a person selects patients only without a selected patient, also for the active condition", () => {
    const note = "No patient is selected. Select patients in the Patients view."
    expect(textOf(selected("", 0))).toContain(note)
    expect(textOf(selected("selected=1", 0))).toContain(note)
    expect(textOf(selected("", 1))).not.toContain(note)
  })
})

describe("the condition of a string field", () => {
  it("has a choice for each value and for \"no value\", with the count and a link that adds the choice to the condition", () => {
    expect(checkboxesIn(groupOf(pane(), "Sex"))).toEqual([
      { text: "female", href: "/samples?v.sex=female", checked: false, count: "1,234" },
      { text: "male", href: "/samples?v.sex=male", checked: false, count: "0" },
      { text: "(no value)", href: "/samples?none=sex", checked: false, count: "5" },
    ])
  })

  it("marks the choices of the condition, with a link that removes the choice from the condition", () => {
    expect(checkboxesIn(groupOf(pane("v.sex=female&none=sex"), "Sex"))).toEqual([
      { text: "female", href: "/samples?none=sex", checked: true, count: "1,234" },
      { text: "male", href: "/samples?v.sex=female&v.sex=male&none=sex", checked: false, count: "0" },
      { text: "(no value)", href: "/samples?v.sex=female", checked: true, count: "5" },
    ])
  })

  it("marks the choices of the condition of the field, and not the choices of the condition of another field", () => {
    const html = pane("v.sampleId=S2&v.sex=male")
    expect(checkboxesIn(groupOf(html, "Sex")).map((choice) => [choice.text, choice.checked])).toEqual([["female", false], ["male", true], ["(no value)", false]])
    expect(checkboxesIn(groupOf(html, "Sample ID")).filter((choice) => choice.checked).map((choice) => choice.text)).toEqual(["S2"])
  })

  it("has links to the view of the pane that keep the other conditions and the tables, and that start at the first page", () => {
    const [female] = checkboxesIn(groupOf(pane("dt=bloodTest&mode=any&v.sex=male&min.age=20&p.sort=f%3Aage&p.page=4&s.size=10&s.page=3", VALUE_COUNTS, "patients"), "Sex"))
    expect(female?.href).toBe("/patients?dt=bloodTest&mode=any&v.sex=female&v.sex=male&min.age=20&p.sort=f%3Aage&s.size=10")
  })

  it("does not offer \"no value\" for a field that has a value in every sample, and has the choice if the URL has the choice", () => {
    const always = withField({ ...SEX, noValue: null })
    expect(checkboxesIn(groupOf(pane("", always), "Sex")).map((choice) => choice.text)).toEqual(["female", "male"])
    expect(checkboxesIn(groupOf(pane("none=sex", always), "Sex")).at(-1)).toEqual({ text: "(no value)", href: "/samples", checked: true, count: "" })
  })

  it("lists a value of the URL that no sample has, so that a person can remove the value", () => {
    const html = pane("v.sex=half", withField({ ...SEX, selected: [{ value: "half", count: 0 }] }))
    // The value is at its place in the ascending order.
    expect(checkboxesIn(groupOf(html, "Sex")).map((choice) => [choice.text, choice.checked, choice.count])).toEqual([["female", false, "1,234"], ["half", true, "0"], ["male", false, "0"], ["(no value)", false, "5"]])
  })

  it("shows the empty text as a value with a text of its own, and a value with a character of HTML as text", () => {
    const html = pane("", withField({ ...SEX, values: [{ value: "", count: 2 }, { value: "<b>&\"", count: 1 }] }))
    expect(checkboxesIn(groupOf(html, "Sex")).slice(0, 2)).toEqual([
      { text: "(empty text)", href: "/samples?v.sex=", checked: false, count: "2" },
      { text: "<b>&\"", href: "/samples?v.sex=%3Cb%3E%26%22", checked: false, count: "1" },
    ])
    expect(html).not.toContain("<b>")
  })

  it("lists the first values, and has a button for the other values", () => {
    expect(FIRST_VALUES).toBe(6)
    const html = groupOf(pane(), "Sample ID")
    expect(checkboxesIn(html).map((choice) => choice.text)).toEqual(["S1", "S2", "S3", "S4", "S5", "S6"])
    expect(buttonsIn(html)).toEqual([{ text: "2 more", enabled: true, icons: ["chevron-right"] }])
    // The control is a text with an arrow, and not a button with a line.
    expect(/<button\b[^>]*class="([^"]*)"/.exec(html)?.[1]).not.toContain("border")
    expect(html).toContain("aria-expanded=\"false\"")
  })

  it("has no button for a field with only the first values", () => {
    const six = withField({ field: "sampleId", values: ["S1", "S2", "S3", "S4", "S5", "S6"].map((value) => ({ value, count: 1 })), selected: [], noValue: null })
    const html = groupOf(pane("", six), "Sample ID")
    expect(checkboxesIn(html)).toHaveLength(6)
    expect(html).not.toContain("<button")
  })

  it("lists a value of the condition also after the first values, so that a condition is in sight", () => {
    const html = groupOf(pane("v.sampleId=S8"), "Sample ID")
    expect(checkboxesIn(html).map((choice) => [choice.text, choice.checked])).toEqual([["S1", false], ["S2", false], ["S3", false], ["S4", false], ["S5", false], ["S6", false], ["S8", true]])
    expect(buttonsIn(html).map((button) => button.text)).toEqual(["1 more"])
  })

  it("has an input and no list for a field with more values than a view lists", () => {
    const html = groupOf(pane(), "Patient ID")
    expect(html).toContain("type=\"search\"")
    expect(html).toContain("aria-label=\"Find a value of Patient ID\"")
    expect(checkboxesIn(html)).toEqual([])
    expect(html).not.toContain("<ul")
    expect(groupOf(pane(), "Sample ID")).not.toContain("type=\"search\"")
  })

  it("lists the values of the condition of a field with more values than a view lists, in ascending order", () => {
    const counts = withField({ field: "patientId", values: null, selected: [{ value: "P7", count: 2 }, { value: "P10", count: 0 }], noValue: null })
    expect(checkboxesIn(groupOf(pane("v.patientId=P7&v.patientId=P10", counts), "Patient ID"))).toEqual([
      { text: "P10", href: "/samples?v.patientId=P7", checked: true, count: "0" },
      { text: "P7", href: "/samples?v.patientId=P10", checked: true, count: "2" },
    ])
  })
})

describe("the condition on data types", () => {
  it("has a choice for each data type of the tree, with the count and a link that adds the data type to the condition", () => {
    expect(checkboxesIn(groupOf(pane("", VALUE_COUNTS, "patients"), "Data type"))).toEqual([
      { text: "16S Sequencing", href: "/patients?dt=16sSequencing", checked: false, count: "3" },
      { text: "Metagenome Sequencing", href: "/patients?dt=metagenomeSequencing", checked: false, count: "0" },
      { text: "Blood test", href: "/patients?dt=bloodTest", checked: false, count: "4,321" },
    ])
  })

  it("marks the selected data types, with a link that removes the data type and keeps the mode", () => {
    expect(checkboxesIn(groupOf(pane("dt=bloodTest&dt=16sSequencing&mode=patient"), "Data type")).map((choice) => [choice.text, choice.checked, choice.href])).toEqual([
      ["16S Sequencing", true, "/samples?dt=bloodTest&mode=patient"],
      ["Metagenome Sequencing", false, "/samples?dt=16sSequencing&dt=metagenomeSequencing&dt=bloodTest&mode=patient"],
      ["Blood test", true, "/samples?dt=16sSequencing&mode=patient"],
    ])
  })

  it("has a group closed at first, and open if the group has a selected data type", () => {
    expect(pane()).toContain("<details><summary")
    expect(pane("dt=bloodTest")).toContain("<details><summary")
    expect(pane("dt=metagenomeSequencing")).toContain("<details open=\"\"><summary")
    expect(textOf(/<summary[^>]*>(.*?)<\/summary>/.exec(pane())?.[1] ?? "")).toBe("Microbiome")
  })

  it("has a group open if a group in the group has a selected data type", () => {
    const config = exampleConfig()
    config.selector.dataType = [{ id: "outer", label: "Outer", child: [{ id: "inner", label: "Inner", child: [{ id: "deep", label: "Deep" }] }, { id: "other", label: "Other", child: [{ id: "far", label: "Far" }] }] }]
    const html = pane("dt=deep", { dataTypes: [{ id: "deep", count: 1 }, { id: "far", count: 2 }], fields: [] }, "samples", config)
    expect([...html.matchAll(/<details( open="")?><summary[^>]*>(.*?)<\/summary>/g)].map(([, open, label = ""]) => [textOf(label), open !== undefined])).toEqual([["Outer", true], ["Inner", true], ["Other", false]])
    // The mark of each group tells whether the group is open.
    const marks = { open: renderToStaticMarkup(<TreeMark open />), closed: renderToStaticMarkup(<TreeMark open={false} />) }
    expect([...html.matchAll(/<summary[^>]*>(.*?)<\/summary>/g)].map(([, content = ""]) => [content.includes(marks.open), content.includes(marks.closed)])).toEqual([[true, false], [true, false], [false, true]])
    expect(checkboxesIn(groupOf(html, "Data type")).map((choice) => [choice.text, choice.checked, choice.count])).toEqual([["Deep", true, "1"], ["Far", false, "2"]])
  })

  it("has the buttons that open and close every group in the line of its name, only for a tree with a group", () => {
    const names = (html: string): string[] => buttonsIn(headingLineOf(groupOf(html, "Data type"))).map((button) => button.text)
    expect(names(pane())).toEqual(["Open all items of Data type", "Close all items of Data type"])
    const flat = exampleConfig()
    flat.selector.dataType = [{ id: "bloodTest", label: "Blood test" }, { id: "16sSequencing", label: "16S Sequencing" }]
    expect(names(pane("", { dataTypes: [], fields: [] }, "samples", flat))).toEqual([])
    // The condition of a field is a list, and has no such button.
    expect(buttonsIn(headingLineOf(groupOf(pane(), "Sex")))).toEqual([])
    expect(buttonsIn(headingLineOf(groupOf(pane(), "Sample ID")))).toEqual([])
  })

  it("has the three modes, marks the mode of the URL, and keeps the selected data types in the link of a mode", () => {
    expect(radiosIn(pane("dt=bloodTest"))).toEqual([
      { text: "All in one sample", href: "/samples?dt=bloodTest", checked: true, count: "" },
      { text: "All in one patient", href: "/samples?dt=bloodTest&mode=patient", checked: false, count: "" },
      { text: "Any", href: "/samples?dt=bloodTest&mode=any", checked: false, count: "" },
    ])
    expect(radiosIn(pane("mode=any")).map((choice) => choice.checked)).toEqual([false, false, true])
  })
})

describe("the condition of an integer field or a date field", () => {
  it("has an input for each limit, with the limit of the URL", () => {
    const age = groupOf(pane("min.age=20&max.samplingDate=2020-12-31"), "Age")
    expect([...age.matchAll(/<input[^>]*>/g)].map(([input]) => [/aria-label="([^"]*)"/.exec(input)?.[1], /type="([^"]*)"/.exec(input)?.[1], /value="([^"]*)"/.exec(input)?.[1]])).toEqual([["Age: from", "text", "20"], ["Age: to", "text", ""]])
    const date = groupOf(pane("min.age=20&max.samplingDate=2020-12-31"), "Sampling date")
    expect([...date.matchAll(/<input[^>]*>/g)].map(([input]) => [/aria-label="([^"]*)"/.exec(input)?.[1], /type="([^"]*)"/.exec(input)?.[1], /value="([^"]*)"/.exec(input)?.[1]])).toEqual([["Sampling date: from", "date", ""], ["Sampling date: to", "date", "2020-12-31"]])
  })

  it("has no choice and no message before a person enters a limit", () => {
    const age = groupOf(pane(), "Age")
    expect(checkboxesIn(age)).toEqual([])
    expect(age).not.toContain("role=\"alert\"")
  })
})

describe("the periods of a date field", () => {
  /** The links of the periods: the text, the address, and whether the link is the selected choice. */
  function periods(html: string): { text: string, href: string, selected: boolean }[] {
    const group = /<div role="group" aria-label="Sampling date: period until today"[^>]*>(.*?)<\/div>/s.exec(html)?.[1] ?? ""
    return linksIn(group).map((link, index) => ({ ...link, selected: ([...group.matchAll(/<a\b[^>]*>/g)][index]?.[0] ?? "").includes("aria-current=\"true\"") }))
  }

  it("are a link for no range and a link for each period, and a period sets the lower limit to its first day and leaves the upper limit empty", () => {
    expect(periods(pane("v.sex=male&s.page=3"))).toEqual([
      { text: "All", href: "/samples?v.sex=male", selected: true },
      { text: "1 month", href: "/samples?v.sex=male&min.samplingDate=2026-11-30", selected: false },
      { text: "6 months", href: "/samples?v.sex=male&min.samplingDate=2026-06-30", selected: false },
      { text: "1 year", href: "/samples?v.sex=male&min.samplingDate=2025-12-30", selected: false },
      { text: "5 years", href: "/samples?v.sex=male&min.samplingDate=2021-12-30", selected: false },
    ])
  })

  it("end at the date of today that the pane gets, and use the last day of a month that is shorter than the day of today", () => {
    expect(periods(pane("", VALUE_COUNTS, "samples", CONFIG, 0, "2028-03-31")).map((link) => link.href)).toEqual([
      "/samples",
      "/samples?min.samplingDate=2028-02-29",
      "/samples?min.samplingDate=2027-09-30",
      "/samples?min.samplingDate=2027-03-31",
      "/samples?min.samplingDate=2023-03-31",
    ])
  })

  it("mark the period whose first day is the lower limit of a range without an upper limit, and no link for another range", () => {
    const selected = (query: string): string[] => periods(pane(query)).filter((link) => link.selected).map((link) => link.text)
    expect(selected("min.samplingDate=2026-06-30")).toEqual(["6 months"])
    expect(selected("min.samplingDate=2021-12-30")).toEqual(["5 years"])
    // The day before the first day of a period is the range of no link.
    expect(selected("min.samplingDate=2026-06-29")).toEqual([])
    expect(selected("min.samplingDate=2026-06-30&max.samplingDate=2026-12-30")).toEqual([])
    expect(selected("max.samplingDate=2026-12-30")).toEqual([])
  })

  it("replace a range of the field with the range of the period, and the link for no range removes the range", () => {
    const links = periods(pane("min.samplingDate=2020-01-01&max.samplingDate=2020-12-31&min.age=20"))
    expect(links.map((link) => link.href)).toEqual([
      "/samples?min.age=20",
      "/samples?min.age=20&min.samplingDate=2026-11-30",
      "/samples?min.age=20&min.samplingDate=2026-06-30",
      "/samples?min.age=20&min.samplingDate=2025-12-30",
      "/samples?min.age=20&min.samplingDate=2021-12-30",
    ])
  })

  it("are not in the condition of an integer field", () => {
    expect(groupOf(pane(), "Age")).not.toContain("period until today")
    expect(groupOf(pane(), "Sampling date")).toContain("period until today")
  })
})

describe("the parts of a choice", () => {
  /** For each count of the group: the number, the title, and whether the number has the gray of a count. */
  const counts = (html: string): [string, string, boolean][] => [...html.matchAll(/<span title="([^"]*)" class="([^"]*)">([^<]*)<\/span>/g)].map(([, title = "", classes = "", count = ""]) => [count, title, classes.split(" ").includes("text-gray-500")])

  it("have a count in the same gray for every number, with a title that tells the kind of row of the view, in the singular for one row", () => {
    const one = withField({ ...SEX, noValue: 1 })
    expect(counts(groupOf(pane("", one, "patients"), "Sex"))).toEqual([["1,234", "1,234 patients", true], ["0", "0 patients", true], ["1", "1 patient", true]])
    expect(counts(groupOf(pane("", one), "Sex"))).toEqual([["1,234", "1,234 samples", true], ["0", "0 samples", true], ["1", "1 sample", true]])
  })

  it("has a gray text only for a choice that matches no row", () => {
    const texts = [...groupOf(pane(), "Sex").matchAll(/<span class="(min-w-0 [^"]*)">([^<]*)<\/span>/g)].map(([, classes = "", text = ""]) => [text, classes.includes("text-gray-500")])
    expect(texts).toEqual([["female", false], ["male", true], ["(no value)", false]])
  })

  it("continues a long text on the next line in place of cutting it", () => {
    const long = "a long value of a field ".repeat(10).trim()
    const html = groupOf(pane("", withField({ ...SEX, values: [{ value: long, count: 1 }] })), "Sex")
    expect(html).toContain(`[overflow-wrap:anywhere] ">${long}</span>`)
    expect(html).not.toContain("truncate")
  })
})

describe("the short sentence of the mode of the condition on data types", () => {
  const group = (query: string): string => groupOf(pane(query), "Data type")

  it.each([
    ["dt=bloodTest", "One sample has all selected data types."],
    ["mode=patient", "One patient has all selected data types, in one sample or in different samples."],
    ["mode=any", "A sample has at least one selected data type."],
  ])("is below the modes and describes the radio group, for the query %s", (query, hint) => {
    const html = group(query)
    const described = /<div role="radiogroup"[^>]*aria-describedby="([^"]*)"/.exec(html)?.[1]
    expect(described).toBeDefined()
    expect(textOf(new RegExp(`<p id="${described ?? ""}"[^>]*>(.*?)</p>`).exec(html)?.[1] ?? "")).toBe(hint)
    expect(html.indexOf(hint)).toBeGreaterThan(html.lastIndexOf("role=\"radio\""))
  })

  it("leaves one stop of the Tab key in the modes, at the selected mode", () => {
    const stops = (query: string): (string | undefined)[] => [...group(query).matchAll(/<a\b([^>]*role="radio"[^>]*)>/g)].map(([, attributes = ""]) => /\btabindex="([^"]*)"/.exec(attributes)?.[1])
    expect(stops("")).toEqual(["0", "-1", "-1"])
    expect(stops("mode=patient")).toEqual(["-1", "0", "-1"])
    expect(stops("mode=any")).toEqual(["-1", "-1", "0"])
  })
})

describe("the inputs of a range and of a search", () => {
  const inputs = (html: string): string[][] => [...html.matchAll(/<input\b[^>]*class="([^"]*)"/g)].map(([, classes = ""]) => classes.split(" "))

  it("have a gray line that a person sees on white, and no mark of a problem before a search", () => {
    for (const classes of inputs(pane())) expect(classes).toContain("border-gray-500/80")
    expect(pane()).not.toContain("aria-invalid")
    expect(pane()).not.toContain("aria-describedby=\"\"")
  })

  it("have a gray text for an empty date, and not for a date with a value or for a number", () => {
    const gray = (heading: string, query: string): boolean[] => inputs(groupOf(pane(query), heading)).map((classes) => classes.includes("text-gray-500"))
    expect(gray("Sampling date", "")).toEqual([true, true])
    expect(gray("Sampling date", "min.samplingDate=2020-01-01")).toEqual([false, true])
    expect(gray("Age", "")).toEqual([false, false])
  })

  it("have the status of the search below the input and before the values of the condition, without a text before a person enters a text", () => {
    const counts = withField({ field: "patientId", values: null, selected: [{ value: "P7", count: 2 }], noValue: null })
    const html = groupOf(pane("v.patientId=P7", counts), "Patient ID")
    const status = html.indexOf("role=\"status\"")
    expect(status).toBeGreaterThan(html.indexOf("<input"))
    expect(status).toBeLessThan(html.indexOf("<ul"))
    expect(/<p\b[^>]*role="status"[^>]*>([^<]*)<\/p>/.exec(html)?.[1]).toBe("")
  })
})

describe("the parts around the chips and the export", () => {
  it("keeps the focus in the pane on the link that removes every condition after a chip leaves", () => {
    expect(/<a\b[^>]*data-keeps-focus="true"[^>]*>(.*?)<\/a>/s.exec(pane("v.sex=male"))?.[1]).toContain("Clear all")
    expect(pane("v.sex=male").match(/data-keeps-focus/g)).toHaveLength(1)
  })

  it("shows the problem of the export below the button that exports every matching row", () => {
    const html = render(<ConditionsPane view="samples" config={CONFIG} state={stateOf("")} counts={COUNTS} valueCounts={VALUE_COUNTS} selectedPatients={0} today={TODAY} exportMatching={<button type="submit">{EXPORT}</button>} exportProblem={<p role="alert">The export failed.</p>} />, "/samples")
    expect(textOf(resultOf(html))).toBe(`12 / 56 patients 34 / 78 samples ${SENTENCE} ${EXPORT} The export failed.`)
  })
})
