import { describe, expect, it } from "vitest"

import { exampleConfig } from "../data-files/_config"
import type { Config } from "../data-files/config"

import type { MetaFields } from "./columns"
import type { Column } from "./conditions"
import {
  conditionsOf,
  emptyState,
  hrefAfterColumns,
  hrefOf,
  matchingIdsHref,
  needsSelectedPatients,
  nextSort,
  parseLimit,
  readState,
  tsvHref,
  valueFields,
  valuesHref,
  withDataType,
  withMode,
  withRange,
  withSelectedPatients,
  withTable,
  withValue,
  withoutCondition,
  withoutConditions,
  writeState,
  type UrlState,
} from "./state"

const CONFIG = exampleConfig()
const META_FIELDS: MetaFields = [
  { dataType: "16sSequencing", keys: ["filepath", "library"] },
  { dataType: "bloodTest", keys: ["IgE"] },
]

function read(query: string, config: Config = CONFIG, metaFields: MetaFields = META_FIELDS) {
  return readState(config, metaFields, new URLSearchParams(query))
}

/** The state of a query that has no problem. */
function stateOf(query: string): UrlState {
  const result = read(query)
  if (!result.ok) throw new Error(result.problems.join("\n"))
  return result.state
}

/** The problems of a query. */
function problemsOf(query: string): string[] {
  const result = read(query)
  return result.ok ? [] : result.problems
}

const field = (id: string): Column => ({ kind: "field", field: id })

describe("readState", () => {
  it("reads no condition and the default tables from a URL without a query", () => {
    expect(read("")).toEqual({ ok: true, state: emptyState() })
    expect(emptyState()).toEqual({
      values: [],
      ranges: [],
      dataTypes: { ids: [], mode: "sample" },
      selectedPatients: false,
      patients: { sort: null, page: 1, pageSize: 30 },
      samples: { sort: null, page: 1, pageSize: 30 },
    })
  })

  it("reads the values and \"no value\" of a string field, with the values in ascending order and each value one time", () => {
    expect(stateOf("v.sex=male&v.sex=female&v.sex=male&none=sex&v.patientId=P1").values).toEqual([
      { field: "patientId", values: ["P1"], noValue: false },
      { field: "sex", values: ["female", "male"], noValue: true },
    ])
    expect(stateOf("none=sex").values).toEqual([{ field: "sex", values: [], noValue: true }])
  })

  it("reads an empty text as a value, because a field can have an empty text", () => {
    expect(stateOf("v.sex=").values).toEqual([{ field: "sex", values: [""], noValue: false }])
  })

  it("reads the two limits of a range, and reads an empty limit as no limit", () => {
    expect(stateOf("min.age=20&max.age=60&min.samplingDate=2020-01-01").ranges).toEqual([
      { field: "age", min: 20, max: 60 },
      { field: "samplingDate", min: "2020-01-01", max: null },
    ])
    expect(stateOf("min.age=&max.age=-3").ranges).toEqual([{ field: "age", min: null, max: -3 }])
    expect(stateOf("min.age=&max.age=").ranges).toEqual([])
    expect(stateOf("min.age=0&max.age=9007199254740991").ranges).toEqual([{ field: "age", min: 0, max: Number.MAX_SAFE_INTEGER }])
  })

  it("reads the selected data types in the order of the config file, and the mode", () => {
    expect(stateOf("dt=bloodTest&dt=16sSequencing&dt=bloodTest").dataTypes).toEqual({ ids: ["16sSequencing", "bloodTest"], mode: "sample" })
    expect(stateOf("dt=bloodTest&mode=patient").dataTypes).toEqual({ ids: ["bloodTest"], mode: "patient" })
    expect(stateOf("mode=any").dataTypes).toEqual({ ids: [], mode: "any" })
  })

  it("reads whether the condition on the selected patients is active", () => {
    expect(stateOf("selected=1").selectedPatients).toBe(true)
    expect(stateOf("v.sex=male").selectedPatients).toBe(false)
  })

  it("reads the table of each view from the names of the view", () => {
    const state = stateOf("p.sort=n&p.desc=1&p.page=3&p.size=100&s.sort=f%3Aage&s.page=2")
    expect(state.patients).toEqual({ sort: { by: { kind: "matchingSamples" }, descending: true }, page: 3, pageSize: 100 })
    expect(state.samples).toEqual({ sort: { by: field("age"), descending: false }, page: 2, pageSize: 30 })
  })

  it("ignores a name that the app does not write", () => {
    expect(read("utm_source=mail&page=2&col=f%3Asex&v=male")).toEqual({ ok: true, state: emptyState() })
  })

  it("ignores the columns in a URL, because the columns of a table are in the storage of the browser", () => {
    expect(read("p.col=f%3Asex&s.col=&s.col=f%3Aheight")).toEqual({ ok: true, state: emptyState() })
  })

  it("reads an id with the characters that separate the parts of a query", () => {
    const config: Config = {
      filter: {
        fields: [
          { id: "patientId", label: "", type: "string" },
          { id: "sampleId", label: "", type: "string" },
          { id: "dataType", label: "", type: "string" },
          { id: "v.a&b=c", label: "", type: "string" },
          { id: "min.x y#%", label: "", type: "integer" },
        ],
      },
      selector: { dataAvailabilityLabel: "", dataType: [{ id: "f:a\"]", label: "" }] },
    }
    const state: UrlState = {
      ...emptyState(),
      values: [{ field: "v.a&b=c", values: ["1&2", "a b+c"], noValue: true }],
      ranges: [{ field: "min.x y#%", min: 1, max: null }],
      dataTypes: { ids: ["f:a\"]"], mode: "any" },
      patients: { sort: { by: { kind: "availability", dataType: "f:a\"]" }, descending: false }, page: 1, pageSize: 30 },
      samples: { sort: { by: { kind: "meta", dataType: "f:a\"]", key: "\",\"" }, descending: true }, page: 1, pageSize: 10 },
    }
    const metaFields: MetaFields = [{ dataType: "f:a\"]", keys: ["\",\""] }]
    const href = hrefOf("samples", state)
    expect(readState(config, metaFields, new URL(href, "http://localhost").searchParams)).toEqual({ ok: true, state })
  })

  it.each([
    ["v.height=1", "The data have no field \"height\"."],
    ["none=height", "The data have no field \"height\"."],
    ["v.age=30", "The field \"age\" does not have a condition with values."],
    ["none=samplingDate", "The field \"samplingDate\" does not have a condition with values."],
    ["v.dataType=bloodTest", "The field \"dataType\" does not have a condition with values."],
    ["min.height=1", "The data have no field \"height\"."],
    ["max.sex=1", "The field \"sex\" does not have a range."],
    ["min.dataType=1", "The field \"dataType\" does not have a range."],
    ["min.age=1.5", "The limit \"1.5\" of the field \"age\" is not an integer."],
    ["min.age=01", "The limit \"01\" of the field \"age\" is not an integer."],
    ["min.age=-0", "The limit \"-0\" of the field \"age\" is not an integer."],
    ["min.age=1e3", "The limit \"1e3\" of the field \"age\" is not an integer."],
    ["min.age=+1", "The limit \" 1\" of the field \"age\" is not an integer."],
    ["max.age=9007199254740992", "The limit \"9007199254740992\" of the field \"age\" is not an integer."],
    ["max.age=twenty", "The limit \"twenty\" of the field \"age\" is not an integer."],
    ["min.samplingDate=2020-02-30", "The limit \"2020-02-30\" of the field \"samplingDate\" is not a date in the form YYYY-MM-DD."],
    ["max.samplingDate=2020", "The limit \"2020\" of the field \"samplingDate\" is not a date in the form YYYY-MM-DD."],
    ["min.age=1&min.age=2", "The URL has \"min.age\" more than one time."],
    ["dt=genome", "The data have no data type \"genome\"."],
    ["dt=microbiome", "The data have no data type \"microbiome\"."],
    ["mode=all", "\"all\" is not a mode of the condition on data types."],
    ["mode=any&mode=patient", "The URL has \"mode\" more than one time."],
    ["selected=true", "\"true\" is not a value of \"selected\"."],
    ["selected=1&selected=1", "The URL has \"selected\" more than one time."],
    ["p.sort=f%3AdataType", "The data have no column \"f:dataType\" for the sort order."],
    ["p.sort=a%3Amicrobiome", "The data have no column \"a:microbiome\" for the sort order."],
    ["p.sort=sex", "The data have no column \"sex\" for the sort order."],
    ["s.sort=m%3A%5B%22bloodTest%22%2C%22filepath%22%5D", "The data have no column \"m:[\\\"bloodTest\\\",\\\"filepath\\\"]\" for the sort order."],
    ["s.sort=m%3A%5B%22bloodTest%22%5D", "The data have no column \"m:[\\\"bloodTest\\\"]\" for the sort order."],
    ["s.sort=m%3Anot-json", "The data have no column \"m:not-json\" for the sort order."],
    ["s.sort=n", "The data have no column \"n\" for the sort order."],
    ["p.sort=f%3Aheight", "The data have no column \"f:height\" for the sort order."],
    ["p.sort=f%3Aage&p.sort=f%3Asex", "The URL has \"p.sort\" more than one time."],
    ["p.desc=1", "The URL has \"p.desc\" without \"p.sort\"."],
    ["p.sort=f%3Aage&p.desc=yes", "\"yes\" is not a value of \"p.desc\"."],
    ["p.page=0", "\"0\" is not the number of a page."],
    ["p.page=-1", "\"-1\" is not the number of a page."],
    ["s.page=1.5", "\"1.5\" is not the number of a page."],
    ["s.page=9007199254740992", "\"9007199254740992\" is not the number of a page."],
    ["s.page=", "\"\" is not the number of a page."],
    ["s.size=20", "\"20\" is not a number of rows of a page."],
    ["s.size=030", "\"030\" is not a number of rows of a page."],
  ])("returns a problem and no state for the query %s", (query, problem) => {
    expect(read(query)).toEqual({ ok: false, problems: [problem] })
  })

  it("returns every problem of a URL", () => {
    expect(problemsOf("v.height=1&v.sex=male&dt=genome&s.page=0")).toEqual([
      "The data have no field \"height\".",
      "The data have no data type \"genome\".",
      "\"0\" is not the number of a page.",
    ])
  })

  it("returns a problem for a sort order by a meta field that the data entries do not have", () => {
    const query = "s.sort=m%3A%5B%2216sSequencing%22%2C%22filepath%22%5D"
    expect(read(query).ok).toBe(true)
    expect(read(query, CONFIG, [{ dataType: "bloodTest", keys: ["filepath"] }]).ok).toBe(false)
    expect(read(query, CONFIG, []).ok).toBe(false)
  })
})

describe("writeState", () => {
  it("writes no query for no condition and the default tables", () => {
    expect(writeState(emptyState()).toString()).toBe("")
    expect(hrefOf("patients", emptyState())).toBe("/patients")
    expect(hrefOf("samples", emptyState())).toBe("/samples")
  })

  it("writes each part of the state with a name of its own", () => {
    const state: UrlState = {
      values: [{ field: "sex", values: ["female", "male"], noValue: true }],
      ranges: [{ field: "age", min: 20, max: null }, { field: "samplingDate", min: null, max: "2020-12-31" }],
      dataTypes: { ids: ["16sSequencing", "bloodTest"], mode: "patient" },
      selectedPatients: true,
      patients: { sort: { by: { kind: "matchingSamples" }, descending: true }, page: 2, pageSize: 10 },
      samples: { sort: { by: { kind: "meta", dataType: "bloodTest", key: "IgE" }, descending: false }, page: 1, pageSize: 30 },
    }
    expect([...writeState(state)]).toEqual([
      ["dt", "16sSequencing"],
      ["dt", "bloodTest"],
      ["mode", "patient"],
      ["v.sex", "female"],
      ["v.sex", "male"],
      ["none", "sex"],
      ["min.age", "20"],
      ["max.samplingDate", "2020-12-31"],
      ["selected", "1"],
      ["p.sort", "n"],
      ["p.desc", "1"],
      ["p.page", "2"],
      ["p.size", "10"],
      ["s.sort", "m:[\"bloodTest\",\"IgE\"]"],
    ])
  })
})

describe("hrefAfterColumns", () => {
  const state = stateOf("v.sex=male&p.sort=f%3Asex&p.page=4&s.sort=f%3Aage&s.desc=1&s.page=3&s.size=10")

  it("is null for a table that still shows the column of its sort order, so that the view stays at its address", () => {
    expect(hrefAfterColumns("samples", state, [field("sex"), field("age")])).toBeNull()
    expect(hrefAfterColumns("patients", state, [field("sex")])).toBeNull()
    expect(hrefAfterColumns("samples", emptyState(), [])).toBeNull()
  })

  it("is the address with the default order and the first page for a table that does not show the column of its sort order any more", () => {
    expect(hrefAfterColumns("samples", state, [field("sex")])).toBe("/samples?v.sex=male&p.sort=f%3Asex&p.page=4&s.size=10")
    expect(hrefAfterColumns("patients", state, [field("age")])).toBe("/patients?v.sex=male&s.sort=f%3Aage&s.desc=1&s.page=3&s.size=10")
  })

  it("uses the sort order of the view, and not of the other view", () => {
    expect(hrefAfterColumns("patients", state, [field("sex")])).toBeNull()
    expect(hrefAfterColumns("samples", state, [field("age")])).toBeNull()
  })

  it("is null for the sort order by the number of matching samples, which is not a chosen column", () => {
    expect(hrefAfterColumns("patients", stateOf("p.sort=n&p.page=2"), [])).toBeNull()
  })
})

describe("withTable", () => {
  it("changes only the given parts of the table of one view", () => {
    const state = withTable(emptyState(), "patients", { page: 4 })
    expect(state.patients).toEqual({ sort: null, page: 4, pageSize: 30 })
    expect(state.samples).toEqual(emptyState().samples)
    expect(withTable(state, "samples", { pageSize: 100 }).patients.page).toBe(4)
  })
})

describe("nextSort", () => {
  it("goes from the default order to ascending, to descending, and back to the default order", () => {
    const age = field("age")
    expect(nextSort(null, age)).toEqual({ by: age, descending: false })
    expect(nextSort({ by: age, descending: false }, age)).toEqual({ by: age, descending: true })
    expect(nextSort({ by: age, descending: true }, age)).toBeNull()
  })

  it("starts with ascending for another column than the current column", () => {
    expect(nextSort({ by: field("age"), descending: true }, field("sex"))).toEqual({ by: field("sex"), descending: false })
    expect(nextSort({ by: { kind: "availability", dataType: "age" }, descending: false }, field("age"))).toEqual({ by: field("age"), descending: false })
  })
})

describe("conditionsOf", () => {
  const state: UrlState = { ...stateOf("v.sex=male&min.age=20&dt=bloodTest&mode=any"), selectedPatients: true }

  it("has the ids of the selected patients only for the Samples view with the active condition", () => {
    expect(conditionsOf(state, "samples", ["P1"])).toEqual({
      values: [{ field: "sex", values: ["male"], noValue: false }],
      ranges: [{ field: "age", min: 20, max: null }],
      dataTypes: { ids: ["bloodTest"], mode: "any" },
      selectedPatients: ["P1"],
    })
    expect(conditionsOf(state, "patients", ["P1"]).selectedPatients).toBeNull()
    expect(conditionsOf({ ...state, selectedPatients: false }, "samples", ["P1"]).selectedPatients).toBeNull()
  })

  it("has no sample for the active condition without a selected patient", () => {
    expect(conditionsOf(state, "samples", []).selectedPatients).toEqual([])
  })
})

describe("parseLimit", () => {
  it("reads an integer, a date, and an empty text as an empty limit", () => {
    expect(parseLimit("integer", "20")).toBe(20)
    expect(parseLimit("integer", "-3")).toBe(-3)
    expect(parseLimit("integer", "0")).toBe(0)
    expect(parseLimit("integer", String(Number.MAX_SAFE_INTEGER))).toBe(Number.MAX_SAFE_INTEGER)
    expect(parseLimit("date", "2020-02-29")).toBe("2020-02-29")
    expect(parseLimit("integer", "")).toBeNull()
    expect(parseLimit("date", "")).toBeNull()
  })

  it.each([
    ["integer", "1.5"],
    ["integer", "01"],
    ["integer", "-0"],
    ["integer", "1e3"],
    ["integer", " 1"],
    ["integer", "twenty"],
    ["integer", "9007199254740992"],
    ["integer", "2020-01-01"],
    ["date", "2020-02-30"],
    ["date", "2020"],
    ["date", "20200101"],
    ["date", "10000-01-01"],
    ["string", "a"],
    ["string", "2020-01-01"],
    ["string", "1"],
  ] as const)("does not read the text of the type %s: %s", (type, text) => {
    expect(parseLimit(type, text)).toBeUndefined()
  })
})

describe("valueFields", () => {
  it("has the string fields other than dataType, in the order of the config file", () => {
    expect(valueFields(CONFIG).map((one) => one.id)).toEqual(["patientId", "sampleId", "sex"])
  })
})

describe("a change of the conditions", () => {
  const start = stateOf("v.sex=male&min.age=20&dt=bloodTest&mode=any&p.page=3&p.size=10&s.page=2&s.sort=f%3Aage")

  it("adds a value to the condition of a field, in ascending order, and removes the value", () => {
    const two = withValue(CONFIG, start, "sex", "female", true)
    expect(two.values).toEqual([{ field: "sex", values: ["female", "male"], noValue: false }])
    expect(withValue(CONFIG, two, "sex", "male", false).values).toEqual([{ field: "sex", values: ["female"], noValue: false }])
    expect(withValue(CONFIG, start, "sex", "male", false).values).toEqual([])
  })

  it("has the values in the order of the code points, which differs from the order of the UTF-16 code units", () => {
    // U+FF21 is before U+20BB7, and the first code unit of U+20BB7 is before U+FF21.
    const state = withValue(CONFIG, withValue(CONFIG, emptyState(), "sex", "\u{20BB7}", true), "sex", "\uFF21", true)
    expect(state.values).toEqual([{ field: "sex", values: ["\uFF21", "\u{20BB7}"], noValue: false }])
  })

  it("keeps a value one time if the condition has the value already", () => {
    expect(withValue(CONFIG, start, "sex", "male", true).values).toEqual(start.values)
  })

  it("adds and removes \"no value\", which is not the empty text", () => {
    const both = withValue(CONFIG, withValue(CONFIG, start, "sex", null, true), "sex", "", true)
    expect(both.values).toEqual([{ field: "sex", values: ["", "male"], noValue: true }])
    expect(withValue(CONFIG, both, "sex", null, false).values).toEqual([{ field: "sex", values: ["", "male"], noValue: false }])
    expect(withValue(CONFIG, both, "sex", "", false).values).toEqual([{ field: "sex", values: ["male"], noValue: true }])
    expect(withValue(CONFIG, emptyState(), "sex", null, true).values).toEqual([{ field: "sex", values: [], noValue: true }])
    expect(withValue(CONFIG, withValue(CONFIG, emptyState(), "sex", null, true), "sex", null, false).values).toEqual([])
  })

  it("has the conditions in the order of the fields of the config file", () => {
    const state = withValue(CONFIG, withValue(CONFIG, start, "sampleId", "S1", true), "patientId", "P1", true)
    expect(state.values.map((condition) => condition.field)).toEqual(["patientId", "sampleId", "sex"])
    const ranges = withRange(CONFIG, withRange(CONFIG, emptyState(), "samplingDate", null, "2020-12-31"), "age", 1, 2)
    expect(ranges.ranges).toEqual([{ field: "age", min: 1, max: 2 }, { field: "samplingDate", min: null, max: "2020-12-31" }])
  })

  it("sets the two limits of a range, and removes the range for two empty limits", () => {
    expect(withRange(CONFIG, start, "age", null, 60).ranges).toEqual([{ field: "age", min: null, max: 60 }])
    expect(withRange(CONFIG, start, "age", null, null).ranges).toEqual([])
    expect(withRange(CONFIG, start, "samplingDate", null, null).ranges).toEqual(start.ranges)
  })

  it("adds a data type in the order of the config file, and removes the data type", () => {
    const two = withDataType(CONFIG, start, "16sSequencing", true)
    expect(two.dataTypes).toEqual({ ids: ["16sSequencing", "bloodTest"], mode: "any" })
    expect(withDataType(CONFIG, two, "bloodTest", false).dataTypes).toEqual({ ids: ["16sSequencing"], mode: "any" })
    expect(withDataType(CONFIG, start, "bloodTest", true).dataTypes).toEqual(start.dataTypes)
  })

  it("changes the mode, and keeps the selected data types", () => {
    expect(withMode(start, "patient").dataTypes).toEqual({ ids: ["bloodTest"], mode: "patient" })
  })

  it("removes the condition of one field, and keeps the mode without a data type", () => {
    expect(withoutCondition(start, "sex")).toMatchObject({ values: [], ranges: start.ranges, dataTypes: start.dataTypes })
    expect(withoutCondition(start, "age")).toMatchObject({ values: start.values, ranges: [], dataTypes: start.dataTypes })
    expect(withoutCondition(start, "dataType")).toMatchObject({ values: start.values, ranges: start.ranges, dataTypes: { ids: [], mode: "any" } })
  })

  it("removes every condition, and keeps the sort orders and the numbers of rows of the tables", () => {
    const cleared = withoutConditions(start)
    expect(cleared).toEqual({
      ...start,
      values: [],
      ranges: [],
      dataTypes: { ids: [], mode: "any" },
      patients: { ...start.patients, page: 1 },
      samples: { ...start.samples, page: 1 },
    })
    expect(hrefOf("samples", cleared)).toBe("/samples?mode=any&p.size=10&s.sort=f%3Aage")
  })

  it("removes the condition on the selected patients together with every condition, and only then", () => {
    const selected = stateOf("v.sex=male&dt=bloodTest&selected=1&s.sort=f%3Aage")
    expect(withoutConditions(selected).selectedPatients).toBe(false)
    expect(hrefOf("samples", withoutConditions(selected))).toBe("/samples?s.sort=f%3Aage")
    expect(hrefOf("patients", withoutConditions(stateOf("selected=1")))).toBe("/patients")
    // A change of one condition keeps the condition on the selected patients.
    expect(withoutCondition(selected, "sex").selectedPatients).toBe(true)
    expect(withoutCondition(selected, "dataType").selectedPatients).toBe(true)
    expect(withValue(CONFIG, selected, "sex", "male", false).selectedPatients).toBe(true)
    expect(withMode(selected, "any").selectedPatients).toBe(true)
  })

  it("makes the condition on the selected patients active or not active, and keeps the other conditions", () => {
    const active = withSelectedPatients(start, true)
    expect(active).toEqual({ ...start, selectedPatients: true, patients: { ...start.patients, page: 1 }, samples: { ...start.samples, page: 1 } })
    expect(withSelectedPatients(active, true)).toEqual(active)
    expect(withSelectedPatients(active, false)).toEqual({ ...active, selectedPatients: false })
    expect(hrefOf("samples", withSelectedPatients(stateOf("v.sex=male"), true))).toBe("/samples?v.sex=male&selected=1")
  })

  it.each([
    ["a value", (state: UrlState) => withValue(CONFIG, state, "sex", "female", true)],
    ["a range", (state: UrlState) => withRange(CONFIG, state, "age", 1, 2)],
    ["a data type", (state: UrlState) => withDataType(CONFIG, state, "16sSequencing", true)],
    ["the mode", (state: UrlState) => withMode(state, "sample")],
    ["a removed condition", (state: UrlState) => withoutCondition(state, "sex")],
    ["the condition on the selected patients", (state: UrlState) => withSelectedPatients(state, true)],
  ])("starts the tables of both views at the first page after a change of %s, because other conditions give other rows", (_, change) => {
    const changed = change(start)
    expect(changed.patients).toEqual({ ...start.patients, page: 1 })
    expect(changed.samples).toEqual({ ...start.samples, page: 1 })
  })
})

describe("valuesHref", () => {
  it("has the view, the field, the text, and the conditions, and not the tables", () => {
    const state = stateOf("v.sex=male&min.age=20&dt=bloodTest&mode=any&selected=1&p.page=3&s.sort=f%3Aage")
    const href = valuesHref("samples", state, "patientId", "a b&c")
    expect(href).toBe("/values?dt=bloodTest&mode=any&v.sex=male&min.age=20&selected=1&view=samples&field=patientId&text=a+b%26c")
    expect(valuesHref("samples", withTable(state, "samples", { page: 9, sort: null }), "patientId", "a b&c")).toBe(href)
  })

  it("has a query that readState reads as the same conditions", () => {
    const state = stateOf("v.sex=male&none=sex&max.samplingDate=2020-01-01&dt=bloodTest")
    const read = readState(CONFIG, META_FIELDS, new URL(valuesHref("patients", state, "sex", "x"), "http://localhost").searchParams)
    expect(read).toEqual({ ok: true, state })
  })
})

describe("matchingIdsHref", () => {
  it("has the view and the conditions, and not the tables", () => {
    const state = stateOf("v.sex=male&min.age=20&dt=bloodTest&mode=any&selected=1&p.page=3&s.sort=f%3Aage")
    expect(matchingIdsHref("samples", state)).toBe("/matching-ids/samples?dt=bloodTest&mode=any&v.sex=male&min.age=20&selected=1")
    expect(matchingIdsHref("patients", withTable(state, "patients", { page: 9, pageSize: 100 }))).toBe("/matching-ids/patients?dt=bloodTest&mode=any&v.sex=male&min.age=20&selected=1")
  })

  it("has no query for a state without a condition", () => {
    expect(matchingIdsHref("patients", stateOf("p.page=3&s.size=100"))).toBe("/matching-ids/patients")
  })
})

describe("tsvHref", () => {
  it("has the view, the conditions, and the sort order of the table of the view, and not the pages and not the table of the other view", () => {
    const state = stateOf("v.sex=male&min.age=20&dt=bloodTest&mode=any&selected=1&p.sort=n&p.desc=1&p.page=3&p.size=10&s.sort=f%3Aage&s.page=2&s.size=100")
    expect(tsvHref("patients", state)).toBe("/tsv/patients?dt=bloodTest&mode=any&v.sex=male&min.age=20&selected=1&p.sort=n&p.desc=1")
    expect(tsvHref("samples", state)).toBe("/tsv/samples?dt=bloodTest&mode=any&v.sex=male&min.age=20&selected=1&s.sort=f%3Aage")
  })

  it("has no query for a state without a condition and with the default order", () => {
    expect(tsvHref("samples", stateOf("p.sort=n&s.page=3&s.size=100"))).toBe("/tsv/samples")
  })

  it("is an address that readState reads as the conditions and the sort order of the state", () => {
    const state = stateOf("v.sex=male&none=sex&max.samplingDate=2020-01-01&dt=16sSequencing&s.sort=m%3A%5B%2216sSequencing%22%2C%22filepath%22%5D&s.desc=1&s.page=4")
    const read = readState(CONFIG, META_FIELDS, new URL(tsvHref("samples", state), "http://localhost").searchParams)
    expect(read).toEqual({ ok: true, state: { ...state, samples: { ...state.samples, page: 1 } } })
  })
})

describe("needsSelectedPatients", () => {
  it("is true only for the Samples view with the active condition on the selected patients", () => {
    expect(needsSelectedPatients("samples", new URLSearchParams("v.sex=male&selected=1"))).toBe(true)
    expect(needsSelectedPatients("patients", new URLSearchParams("v.sex=male&selected=1"))).toBe(false)
    expect(needsSelectedPatients("samples", new URLSearchParams("v.sex=male"))).toBe(false)
    expect(needsSelectedPatients("samples", new URLSearchParams(""))).toBe(false)
  })

  it("is false for a value that readState does not read as the active condition", () => {
    expect(needsSelectedPatients("samples", new URLSearchParams("selected=0"))).toBe(false)
    expect(needsSelectedPatients("samples", new URLSearchParams("selected="))).toBe(false)
    expect(needsSelectedPatients("samples", new URLSearchParams("v.selected=1"))).toBe(false)
  })
})
