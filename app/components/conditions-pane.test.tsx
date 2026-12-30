import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { exampleConfig } from "~/data-files/_config"
import type { Config } from "~/data-files/config"
import type { View } from "~/search/conditions"
import { readState, type UrlState } from "~/search/state"
import type { FieldCounts, ValueCounts } from "~/search/view.server"

import { checkboxesIn, groupOf, radiosIn, render, textOf } from "./_render"
import { ConditionsPane, FIRST_VALUES } from "./conditions-pane"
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

function pane(query = "", valueCounts: ValueCounts = VALUE_COUNTS, view: View = "samples", config: Config = CONFIG, selectedPatients = 0): string {
  return render(<ConditionsPane view={view} config={config} state={stateOf(query, config)} valueCounts={valueCounts} selectedPatients={selectedPatients} />, `/${view}`)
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

describe("the condition on the selected patients", () => {
  const selected = (query: string, count: number): string => groupOf(pane(query, VALUE_COUNTS, "samples", CONFIG, count), "Selected patients")

  it("has one choice that makes the condition active, and that starts the tables at the first page", () => {
    expect(checkboxesIn(selected("v.sex=male&s.page=3&p.page=2&s.size=10", 5))).toEqual([
      { text: "Only the samples of the selected patients", href: "/samples?v.sex=male&selected=1&s.size=10", checked: false, count: "" },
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
    expect(textOf(selected("", 0))).toBe("Selected patients 0 Only the samples of the selected patients")
  })

  it("has the light color of the view only while the condition is active, so that a person does not miss the condition", () => {
    const tinted = (html: string): boolean => (/^<div role="group"[^>]*>/.exec(html)?.[0] ?? "").includes("bg-view-tint")
    expect(tinted(selected("selected=1", 5))).toBe(true)
    expect(tinted(selected("", 5))).toBe(false)
    expect(tinted(groupOf(pane("selected=1", VALUE_COUNTS, "samples", CONFIG, 5), "Sex"))).toBe(false)
  })

  it("offers the choice also without a selected patient, in a light color like a choice that matches no row", () => {
    expect(selected("", 0)).toContain("text-gray-400")
    expect(selected("", 5)).not.toContain("text-gray-400")
    // The active choice is not light, so that a person sees the condition that gives no sample.
    expect(selected("selected=1", 0)).not.toContain("text-gray-400")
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
    expect(textOf(/<button[^>]*>(.*?)<\/button>/.exec(html)?.[1] ?? "")).toBe("2 more")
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
    expect(textOf(/<button[^>]*>(.*?)<\/button>/.exec(html)?.[1] ?? "")).toBe("1 more")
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
