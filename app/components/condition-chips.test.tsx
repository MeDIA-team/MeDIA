import { describe, expect, it } from "vitest"

import { exampleConfig } from "~/data-files/_config"
import type { View } from "~/search/conditions"
import { readState, type UrlState } from "~/search/state"

import { chipTextsIn, hrefOfLabel, iconsIn, linksIn, render } from "./_render"
import { CHIP_VALUES, ConditionChips, chipsOf } from "./condition-chips"

const CONFIG = exampleConfig()

function stateOf(query: string): UrlState {
  const read = readState(CONFIG, [], new URLSearchParams(query))
  if (!read.ok) throw new Error(read.problems.join("\n"))
  return read.state
}

function chips(query: string, view: View = "patients", selectedPatients = 0): string {
  return render(<ConditionChips chips={chipsOf(view, CONFIG, stateOf(query), selectedPatients)} />, `/${view}`)
}

describe("chipsOf", () => {
  it("has no chip for a state without a condition, also with a mode and with tables", () => {
    expect(chipsOf("samples", CONFIG, stateOf("mode=any&s.page=2&p.sort=f%3Aage"), 3)).toEqual([])
  })

  it("has one chip for each field with a condition, first the data types and then the fields in the order of the config file", () => {
    const query = "min.age=20&v.sex=male&v.sex=female&none=sex&v.patientId=P1&dt=bloodTest&dt=16sSequencing&mode=patient&max.samplingDate=2020-12-31&s.page=3"
    expect(chipsOf("samples", CONFIG, stateOf(query), 0)).toEqual([
      { field: "dataType", name: "Data type", note: "All in one patient", values: ["16S Sequencing", "Blood test"], href: "/samples?mode=patient&v.patientId=P1&v.sex=female&v.sex=male&none=sex&min.age=20&max.samplingDate=2020-12-31" },
      { field: "patientId", name: "Patient ID", note: null, values: ["P1"], href: "/samples?dt=16sSequencing&dt=bloodTest&mode=patient&v.sex=female&v.sex=male&none=sex&min.age=20&max.samplingDate=2020-12-31" },
      { field: "sex", name: "Sex", note: null, values: ["female", "male", "(no value)"], href: "/samples?dt=16sSequencing&dt=bloodTest&mode=patient&v.patientId=P1&min.age=20&max.samplingDate=2020-12-31" },
      { field: "age", name: "Age", note: null, values: ["from 20"], href: "/samples?dt=16sSequencing&dt=bloodTest&mode=patient&v.patientId=P1&v.sex=female&v.sex=male&none=sex&max.samplingDate=2020-12-31" },
      { field: "samplingDate", name: "Sampling date", note: null, values: ["to 2020-12-31"], href: "/samples?dt=16sSequencing&dt=bloodTest&mode=patient&v.patientId=P1&v.sex=female&v.sex=male&none=sex&min.age=20" },
    ])
  })

  it("has the mode only for two data types or more, because the three modes match the same samples for one data type", () => {
    const notes = (query: string) => chipsOf("samples", CONFIG, stateOf(query), 0).map((chip) => [chip.name, chip.note])
    expect(notes("dt=bloodTest&mode=any")).toEqual([["Data type", null]])
    expect(notes("dt=bloodTest&dt=16sSequencing")).toEqual([["Data type", "All in one sample"]])
    expect(notes("dt=bloodTest&dt=16sSequencing&mode=patient")).toEqual([["Data type", "All in one patient"]])
    expect(notes("dt=bloodTest&dt=16sSequencing&mode=any")).toEqual([["Data type", "Any"]])
  })

  it("has the two limits of a range, the lower limit, or the upper limit", () => {
    const values = (query: string) => chipsOf("samples", CONFIG, stateOf(query), 0).map((chip) => chip.values)
    expect(values("min.age=-5&max.age=60")).toEqual([["-5 – 60"]])
    expect(values("min.age=0")).toEqual([["from 0"]])
    expect(values("max.age=0")).toEqual([["to 0"]])
    expect(values("min.samplingDate=2019-01-01&max.samplingDate=2019-12-31")).toEqual([["2019-01-01 – 2019-12-31"]])
  })

  it("has a text for the empty text, and only \"no value\" for a condition without a value", () => {
    expect(chipsOf("samples", CONFIG, stateOf("v.sex="), 0).map((chip) => chip.values)).toEqual([["(empty text)"]])
    expect(chipsOf("samples", CONFIG, stateOf("none=sex"), 0).map((chip) => chip.values)).toEqual([["(no value)"]])
  })

  it("has the chip of the condition on the selected patients first in the Samples view, with the number of selected patients", () => {
    expect(chipsOf("samples", CONFIG, stateOf("v.sex=male&dt=bloodTest&selected=1&s.page=2"), 1234)).toEqual([
      { field: null, name: "Selected patients", note: null, values: ["1,234"], href: "/samples?dt=bloodTest&v.sex=male" },
      { field: "dataType", name: "Data type", note: null, values: ["Blood test"], href: "/samples?v.sex=male&selected=1" },
      { field: "sex", name: "Sex", note: null, values: ["male"], href: "/samples?dt=bloodTest&selected=1" },
    ])
    expect(chipsOf("samples", CONFIG, stateOf("selected=1"), 0)).toEqual([{ field: null, name: "Selected patients", note: null, values: ["0"], href: "/samples" }])
  })

  it("has no chip of the condition on the selected patients in the Patients view, which does not have the condition, and without the condition", () => {
    expect(chipsOf("patients", CONFIG, stateOf("selected=1"), 5)).toEqual([])
    expect(chipsOf("patients", CONFIG, stateOf("v.sex=male&selected=1"), 5).map((chip) => chip.field)).toEqual(["sex"])
    expect(chipsOf("samples", CONFIG, stateOf("v.sex=male"), 5).map((chip) => chip.field)).toEqual(["sex"])
  })
})

describe("ConditionChips", () => {
  it("shows nothing for a state without a condition", () => {
    expect(chips("mode=any&p.page=2")).toBe("")
  })

  it("shows the name and the values of each condition, with a link that removes the condition", () => {
    const html = chips("v.sex=male&v.sex=female&min.age=20&p.page=5")
    expect(chipTextsIn(html)).toEqual(["Sex: female, male", "Age: from 20"])
    expect(hrefOfLabel(html, "Remove the condition of Sex")).toBe("/patients?min.age=20")
    expect(hrefOfLabel(html, "Remove the condition of Age")).toBe("/patients?v.sex=female&v.sex=male")
    expect(linksIn(html)).toHaveLength(2)
  })

  it("is a link as a whole, with the name of the field, the values, and an icon, and the link tells a reader who does not see the page that a press removes the condition", () => {
    const html = chips("v.sex=male&min.age=20")
    expect(iconsIn(html)).toEqual(["x", "x"])
    expect(linksIn(html).map((link) => link.text)).toEqual(["Sex male", "Age from 20"])
    expect([...html.matchAll(/<a\b[^>]*aria-label="([^"]*)"/g)].map(([, label]) => label)).toEqual(["Remove the condition of Sex", "Remove the condition of Age"])
    // Each chip is one link, so the place for a press is the whole chip.
    expect([...html.matchAll(/<li\b[^>]*>(.*?)<\/li>/gs)].map(([, content = ""]) => content.startsWith("<a ") && content.endsWith("</a>"))).toEqual([true, true])
  })

  it("has the mode of two data types or more before the values, and not in the name of the field", () => {
    expect(chipTextsIn(chips("dt=bloodTest&dt=16sSequencing&mode=patient"))).toEqual(["Data type: All in one patient: 16S Sequencing, Blood test"])
    expect(chipTextsIn(chips("dt=bloodTest&mode=patient"))).toEqual(["Data type: Blood test"])
    expect(chips("dt=bloodTest&dt=16sSequencing&mode=patient")).toContain("title=\"Data type: All in one patient: 16S Sequencing, Blood test\"")
  })

  it("keeps the condition on the selected patients with the link of another condition", () => {
    expect(hrefOfLabel(chips("v.sex=male&min.age=20&selected=1"), "Remove the condition of Sex")).toBe("/patients?min.age=20&selected=1")
  })

  it("shows the condition on the selected patients in the Samples view, with a link that removes only this condition", () => {
    const html = chips("v.sex=male&selected=1", "samples", 5)
    expect(chipTextsIn(html)).toEqual(["Selected patients: 5", "Sex: male"])
    expect(hrefOfLabel(html, "Remove the condition of Selected patients")).toBe("/samples?v.sex=male")
    expect(hrefOfLabel(html, "Remove the condition of Sex")).toBe("/samples?selected=1")
    // The condition alone has a chip, so that a person sees why the view has only a part of the samples.
    expect(chipTextsIn(chips("selected=1", "samples", 0))).toEqual(["Selected patients: 0"])
    expect(chips("selected=1", "patients", 5)).toBe("")
  })

  it("shows the first values of a condition with many values, the number of the other values, and every value in the title", () => {
    expect(CHIP_VALUES).toBe(3)
    const html = chips("v.patientId=P1&v.patientId=P2&v.patientId=P3&v.patientId=P4&v.patientId=P5")
    expect(chipTextsIn(html)).toEqual(["Patient ID: P1, P2, P3 +2"])
    expect(html).toContain("title=\"Patient ID: P1, P2, P3, P4, P5\"")
    expect(chipTextsIn(chips("v.patientId=P1&v.patientId=P2&v.patientId=P3"))).toEqual(["Patient ID: P1, P2, P3"])
  })

  it("shows a value with a character of HTML as text", () => {
    const html = chips("v.sex=%3Cb%3E%26")
    expect(chipTextsIn(html)).toEqual(["Sex: <b>&"])
    expect(html).not.toContain("<b>")
  })

  it("has a line that a person sees and a comma that only a reader who does not see the page hears between two values, and none for one value", () => {
    const html = chips("v.sex=male&v.sex=female")
    expect(html.match(/<span class="sr-only">, <\/span>/g)).toHaveLength(1)
    expect(html.match(/<span aria-hidden="true" class="[^"]*\bborder-l\b[^"]*"><\/span>/g)).toHaveLength(1)
    const one = chips("v.sex=male")
    expect(one).not.toContain("sr-only")
    expect(one).not.toContain("border-l ")
  })

  it("has no line and no comma after the last value that the chip shows, and the number of the other values in gray", () => {
    const html = chips("v.patientId=P1&v.patientId=P2&v.patientId=P3&v.patientId=P4")
    expect(html.match(/<span class="sr-only">, <\/span>/g)).toHaveLength(2)
    expect(html).toContain("<span class=\"text-gray-500\"> +1</span>")
  })

  it("gives the name of the field the same width in each chip, so that the values start at the same place", () => {
    const names = [...chips("v.sex=male&min.age=20").matchAll(/<span data-chip="field" class="([^"]*)"/g)].map(([, classes = ""]) => classes.split(" "))
    expect(names).toHaveLength(2)
    for (const classes of names) expect(classes).toEqual(expect.arrayContaining(["w-28", "flex-none"]))
  })

  it("has a list with the name of the applied conditions", () => {
    expect(chips("v.sex=male")).toContain("<ul aria-label=\"Applied conditions\"")
  })
})
