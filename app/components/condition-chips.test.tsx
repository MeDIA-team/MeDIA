import { describe, expect, it } from "vitest"

import { exampleConfig } from "~/data-files/_config"
import type { View } from "~/search/conditions"
import { readState, type UrlState } from "~/search/state"

import { hrefOfLabel, hrefOfLink, linksIn, render, textOf } from "./_render"
import { CHIP_VALUES, ConditionChips, chipsOf } from "./condition-chips"

const CONFIG = exampleConfig()

function stateOf(query: string): UrlState {
  const read = readState(CONFIG, [], new URLSearchParams(query))
  if (!read.ok) throw new Error(read.problems.join("\n"))
  return read.state
}

function chips(query: string, view: View = "patients", selectedPatients = 0): string {
  return render(<ConditionChips view={view} config={CONFIG} state={stateOf(query)} selectedPatients={selectedPatients} />, `/${view}`)
}

describe("chipsOf", () => {
  it("has no chip for a state without a condition, also with a mode and with tables", () => {
    expect(chipsOf("samples", CONFIG, stateOf("mode=any&s.page=2&p.sort=f%3Aage"), 3)).toEqual([])
  })

  it("has one chip for each field with a condition, first the data types and then the fields in the order of the config file", () => {
    const query = "min.age=20&v.sex=male&v.sex=female&none=sex&v.patientId=P1&dt=bloodTest&dt=16sSequencing&mode=patient&max.samplingDate=2020-12-31&s.page=3"
    expect(chipsOf("samples", CONFIG, stateOf(query), 0)).toEqual([
      { field: "dataType", name: "Data type, all in one patient", values: ["16S Sequencing", "Blood test"], href: "/samples?mode=patient&v.patientId=P1&v.sex=female&v.sex=male&none=sex&min.age=20&max.samplingDate=2020-12-31" },
      { field: "patientId", name: "Patient ID", values: ["P1"], href: "/samples?dt=16sSequencing&dt=bloodTest&mode=patient&v.sex=female&v.sex=male&none=sex&min.age=20&max.samplingDate=2020-12-31" },
      { field: "sex", name: "Sex", values: ["female", "male", "(no value)"], href: "/samples?dt=16sSequencing&dt=bloodTest&mode=patient&v.patientId=P1&min.age=20&max.samplingDate=2020-12-31" },
      { field: "age", name: "Age", values: ["from 20"], href: "/samples?dt=16sSequencing&dt=bloodTest&mode=patient&v.patientId=P1&v.sex=female&v.sex=male&none=sex&max.samplingDate=2020-12-31" },
      { field: "samplingDate", name: "Sampling date", values: ["to 2020-12-31"], href: "/samples?dt=16sSequencing&dt=bloodTest&mode=patient&v.patientId=P1&v.sex=female&v.sex=male&none=sex&min.age=20" },
    ])
  })

  it("names the mode only for two data types or more, because the three modes match the same samples for one data type", () => {
    expect(chipsOf("samples", CONFIG, stateOf("dt=bloodTest&mode=any"), 0).map((chip) => chip.name)).toEqual(["Data type"])
    expect(chipsOf("samples", CONFIG, stateOf("dt=bloodTest&dt=16sSequencing"), 0).map((chip) => chip.name)).toEqual(["Data type, all in one sample"])
    expect(chipsOf("samples", CONFIG, stateOf("dt=bloodTest&dt=16sSequencing&mode=any"), 0).map((chip) => chip.name)).toEqual(["Data type, any"])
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
      { field: null, name: "Selected patients", values: ["1,234"], href: "/samples?dt=bloodTest&v.sex=male" },
      { field: "dataType", name: "Data type", values: ["Blood test"], href: "/samples?v.sex=male&selected=1" },
      { field: "sex", name: "Sex", values: ["male"], href: "/samples?dt=bloodTest&selected=1" },
    ])
    expect(chipsOf("samples", CONFIG, stateOf("selected=1"), 0)).toEqual([{ field: null, name: "Selected patients", values: ["0"], href: "/samples" }])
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
    expect(textOf(html)).toBe("Sex: female, male × Age: from 20 × Clear all")
    expect(hrefOfLabel(html, "Remove the condition of Sex")).toBe("/patients?min.age=20")
    expect(hrefOfLabel(html, "Remove the condition of Age")).toBe("/patients?v.sex=female&v.sex=male")
    expect(linksIn(html)).toHaveLength(3)
  })

  it("has a link that removes every condition, and that keeps the tables", () => {
    const html = chips("v.sex=male&dt=bloodTest&mode=any&p.sort=f%3Aage&p.page=5&s.size=100")
    expect(hrefOfLink(html, "Clear all")).toBe("/patients?mode=any&p.sort=f%3Aage&s.size=100")
  })

  it("removes the condition on the selected patients with the link that removes every condition, and keeps the condition with the link of one condition", () => {
    const html = chips("v.sex=male&min.age=20&selected=1")
    expect(hrefOfLink(html, "Clear all")).toBe("/patients")
    expect(hrefOfLabel(html, "Remove the condition of Sex")).toBe("/patients?min.age=20&selected=1")
  })

  it("shows the condition on the selected patients in the Samples view, with a link that removes only this condition", () => {
    const html = chips("v.sex=male&selected=1", "samples", 5)
    expect(textOf(html)).toBe("Selected patients: 5 × Sex: male × Clear all")
    expect(hrefOfLabel(html, "Remove the condition of Selected patients")).toBe("/samples?v.sex=male")
    expect(hrefOfLabel(html, "Remove the condition of Sex")).toBe("/samples?selected=1")
    expect(hrefOfLink(html, "Clear all")).toBe("/samples")
    // The condition alone has a chip, so that a person sees why the view has only a part of the samples.
    expect(textOf(chips("selected=1", "samples", 0))).toBe("Selected patients: 0 × Clear all")
    expect(chips("selected=1", "patients", 5)).toBe("")
  })

  it("shows the first values of a condition with many values, the number of the other values, and every value in the title", () => {
    expect(CHIP_VALUES).toBe(3)
    const html = chips("v.patientId=P1&v.patientId=P2&v.patientId=P3&v.patientId=P4&v.patientId=P5")
    expect(textOf(html)).toBe("Patient ID: P1, P2, P3 +2 × Clear all")
    expect(html).toContain("title=\"Patient ID: P1, P2, P3, P4, P5\"")
    expect(textOf(chips("v.patientId=P1&v.patientId=P2&v.patientId=P3"))).toBe("Patient ID: P1, P2, P3 × Clear all")
  })
})
