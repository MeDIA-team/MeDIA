import { describe, expect, it } from "vitest"

import { exampleConfig } from "../data-files/_config"
import type { Config } from "../data-files/config"

import type { Column } from "./conditions"
import { conditionsOf, defaultColumns, emptyState, hrefOf, nextSort, readState, shownColumns, withTable, writeState, type MetaFields, type UrlState } from "./state"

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
      patients: { columns: null, sort: null, page: 1, pageSize: 30 },
      samples: { columns: null, sort: null, page: 1, pageSize: 30 },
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
    expect(state.patients).toEqual({ columns: null, sort: { by: { kind: "matchingSamples" }, descending: true }, page: 3, pageSize: 100 })
    expect(state.samples).toEqual({ columns: null, sort: { by: field("age"), descending: false }, page: 2, pageSize: 30 })
  })

  it("reads the chosen columns in the order of the config file, and each column one time", () => {
    const query = new URLSearchParams([
      ["s.col", "m:[\"bloodTest\",\"IgE\"]"],
      ["s.col", "a:bloodTest"],
      ["s.col", "m:[\"16sSequencing\",\"library\"]"],
      ["s.col", "f:age"],
      ["s.col", "a:16sSequencing"],
      ["s.col", "f:patientId"],
      ["s.col", "f:age"],
    ]).toString()
    expect(stateOf(query).samples.columns).toEqual([
      field("patientId"),
      field("age"),
      { kind: "availability", dataType: "16sSequencing" },
      { kind: "meta", dataType: "16sSequencing", key: "library" },
      { kind: "availability", dataType: "bloodTest" },
      { kind: "meta", dataType: "bloodTest", key: "IgE" },
    ])
    expect(stateOf(query).patients.columns).toBeNull()
  })

  it("reads the choice of no column, which differs from the default columns", () => {
    expect(stateOf("p.col=").patients.columns).toEqual([])
    expect(stateOf("p.col=&p.col=f%3Asex").patients.columns).toEqual([field("sex")])
  })

  it("ignores a name that the app does not write", () => {
    expect(read("utm_source=mail&page=2&col=f%3Asex&v=male")).toEqual({ ok: true, state: emptyState() })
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
      samples: { columns: [{ kind: "meta", dataType: "f:a\"]", key: "\",\"" }], sort: { by: { kind: "availability", dataType: "f:a\"]" }, descending: true }, page: 1, pageSize: 10 },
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
    ["p.col=f%3Aheight", "The data have no column \"f:height\"."],
    ["p.col=f%3AdataType", "The data have no column \"f:dataType\"."],
    ["p.col=a%3Amicrobiome", "The data have no column \"a:microbiome\"."],
    ["p.col=sex", "The data have no column \"sex\"."],
    ["p.col=n", "The data have no column \"n\"."],
    ["s.col=m%3A%5B%22bloodTest%22%2C%22filepath%22%5D", "The data have no column \"m:[\\\"bloodTest\\\",\\\"filepath\\\"]\"."],
    ["s.col=m%3A%5B%22bloodTest%22%5D", "The data have no column \"m:[\\\"bloodTest\\\"]\"."],
    ["s.col=m%3Anot-json", "The data have no column \"m:not-json\"."],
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

  it("returns a problem for a column of a meta field that the data entries do not have", () => {
    const query = "s.col=m%3A%5B%2216sSequencing%22%2C%22filepath%22%5D"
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
      patients: { columns: [], sort: { by: { kind: "matchingSamples" }, descending: true }, page: 2, pageSize: 10 },
      samples: { columns: [field("sex"), { kind: "availability", dataType: "bloodTest" }, { kind: "meta", dataType: "bloodTest", key: "IgE" }], sort: { by: field("age"), descending: false }, page: 1, pageSize: 30 },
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
      ["p.col", ""],
      ["p.sort", "n"],
      ["p.desc", "1"],
      ["p.page", "2"],
      ["p.size", "10"],
      ["s.col", "f:sex"],
      ["s.col", "a:bloodTest"],
      ["s.col", "m:[\"bloodTest\",\"IgE\"]"],
      ["s.sort", "f:age"],
    ])
  })
})

describe("the columns of a table", () => {
  it("are every field except dataType if the URL has no columns, and the Patients view also has no sampleId", () => {
    expect(defaultColumns(CONFIG, "samples")).toEqual([field("patientId"), field("sampleId"), field("sex"), field("age"), field("samplingDate")])
    expect(defaultColumns(CONFIG, "patients")).toEqual([field("patientId"), field("sex"), field("age"), field("samplingDate")])
    expect(shownColumns(CONFIG, "patients", emptyState())).toEqual(defaultColumns(CONFIG, "patients"))
  })

  it("are the chosen columns of the view if the URL has columns", () => {
    const state = withTable(emptyState(), "samples", { columns: [field("age")] })
    expect(shownColumns(CONFIG, "samples", state)).toEqual([field("age")])
    expect(shownColumns(CONFIG, "patients", state)).toEqual(defaultColumns(CONFIG, "patients"))
    expect(shownColumns(CONFIG, "samples", withTable(emptyState(), "samples", { columns: [] }))).toEqual([])
  })
})

describe("withTable", () => {
  it("changes only the given parts of the table of one view", () => {
    const state = withTable(emptyState(), "patients", { page: 4 })
    expect(state.patients).toEqual({ columns: null, sort: null, page: 4, pageSize: 30 })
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
