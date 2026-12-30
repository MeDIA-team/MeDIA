import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { DuckDBInstance } from "@duckdb/node-api"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { exampleConfig } from "../data-files/_config"
import { openFiles } from "../database/_database"
import { loadFiles } from "../database/load.server"
import { databaseFile, type Database, type DatabaseFile } from "../database/open.server"

import { withDatabase } from "./_database"
import { ENTRIES, conditions } from "./_example"
import { defaultColumns } from "./columns"
import type { Column, View } from "./conditions"
import { emptyState, withTable, type UrlState } from "./state"
import type { TsvBody } from "./tsv-request"
import { LISTED_VALUES, allEnded, loadMatchingIds, loadTsv, loadValues, loadView, valueCounts, viewResult } from "./view.server"

const CONFIG = exampleConfig()
const field = (id: string): Column => ({ kind: "field", field: id })
/** The columns of a view for a person who chose no columns. */
const first = (view: View): Column[] => defaultColumns(CONFIG, view)
/** The part of the body of a request of a browser without a selected row. */
const NO_SELECTION = { selectedPatients: [], selectedRows: [] }
/** The body of a request of a browser without stored columns. */
const NO_COLUMNS = { columns: null, ...NO_SELECTION }

/** 25 patients `P01` to `P25`. The patient `P<n>` has the age `n` and one sample `S<n>`. */
const MANY = Array.from({ length: 25 }, (_, index) => {
  const number = String(index + 1).padStart(2, "0")
  return { patientId: `P${number}`, sampleId: `S${number}`, dataType: "bloodTest", age: index + 1 }
})

/** The patients `P01`, `P02`, and so on. Each patient has one sample with the same number. */
function patients(count: number): Record<string, unknown>[] {
  return Array.from({ length: count }, (_, index) => {
    const number = String(index + 1).padStart(2, "0")
    return { patientId: `P${number}`, sampleId: `S${number}`, dataType: "bloodTest", sex: index % 2 === 0 ? "female" : "male" }
  })
}

let dir: string
let databasePath: string
let file: DatabaseFile

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "media-view-"))
  databasePath = join(dir, "media.duckdb")
  file = databaseFile(databasePath)
})

afterEach(() => {
  file.close()
  rmSync(dir, { recursive: true, force: true })
})

/** Loads the data entries into the database file of the test. */
async function load(entries: readonly Record<string, unknown>[] = ENTRIES): Promise<void> {
  writeFileSync(join(dir, "config.json"), JSON.stringify(CONFIG))
  writeFileSync(join(dir, "data.jsonl"), entries.map((entry) => JSON.stringify(entry) + "\n").join(""))
  expect(await loadFiles(join(dir, "config.json"), join(dir, "data.jsonl"), databasePath, () => undefined)).toBe(true)
}

describe("allEnded", () => {
  it("returns the results in the order of the queries", async () => {
    const slow = new Promise<string>((resolve) => setTimeout(() => {
      resolve("slow")
    }, 10))
    expect(await allEnded<[string, number]>([slow, Promise.resolve(2)])).toEqual(["slow", 2])
    expect(await allEnded<[]>([])).toEqual([])
  })

  it("fails with the first failure, and only after every query ended, so that no query runs after the request releases the database file", async () => {
    const ended: string[] = []
    const slow = new Promise<number>((resolve) => setTimeout(() => {
      ended.push("slow")
      resolve(1)
    }, 20))
    const later = new Promise<number>((_, reject) => setTimeout(() => {
      ended.push("later")
      reject(new Error("second"))
    }, 10))
    await expect(allEnded<[number, number, number]>([Promise.reject(new Error("first")), slow, later])).rejects.toThrow("first")
    expect(ended).toEqual(["later", "slow"])
  })
})

describe("valueCounts", () => {
  it("returns the count of each data type and of each value of each string field, in the order of the config file", async () => {
    expect(await withDatabase(CONFIG, ENTRIES, (database) => valueCounts(database, "patients", conditions()))).toEqual({
      dataTypes: [{ id: "16sSequencing", count: 3 }, { id: "metagenomeSequencing", count: 1 }, { id: "bloodTest", count: 4 }],
      fields: [
        { field: "patientId", values: ["P1", "P2", "P3", "P4"].map((value) => ({ value, count: 1 })), selected: [], noValue: null },
        { field: "sampleId", values: ["S1", "S2", "S3", "S4", "S5", "S6", "S7"].map((value) => ({ value, count: 1 })), selected: [], noValue: null },
        { field: "sex", values: [{ value: "female", count: 2 }, { value: "male", count: 1 }], selected: [], noValue: 1 },
      ],
    })
  })

  it("counts patients in the Patients view, and samples in the Samples view", async () => {
    // P1 has a blood test in two samples.
    const entries = [
      { patientId: "P1", sampleId: "S1", dataType: "bloodTest", sex: "female" },
      { patientId: "P1", sampleId: "S2", dataType: "bloodTest", sex: "female" },
      { patientId: "P1", sampleId: "S2", dataType: "16sSequencing", sex: "female" },
      { patientId: "P2", sampleId: "S3", dataType: "bloodTest", sex: "female" },
    ]
    const [inPatients, inSamples] = await withDatabase(CONFIG, entries, async (database) => [
      await valueCounts(database, "patients", conditions()),
      await valueCounts(database, "samples", conditions()),
    ])
    expect(inPatients.dataTypes).toEqual([{ id: "16sSequencing", count: 1 }, { id: "metagenomeSequencing", count: 0 }, { id: "bloodTest", count: 2 }])
    expect(inSamples.dataTypes).toEqual([{ id: "16sSequencing", count: 1 }, { id: "metagenomeSequencing", count: 0 }, { id: "bloodTest", count: 3 }])
    expect(inPatients.fields[2]?.values).toEqual([{ value: "female", count: 2 }])
    expect(inSamples.fields[2]?.values).toEqual([{ value: "female", count: 3 }])
    expect(inPatients.fields[0]?.values).toEqual([{ value: "P1", count: 1 }, { value: "P2", count: 1 }])
    expect(inSamples.fields[0]?.values).toEqual([{ value: "P1", count: 2 }, { value: "P2", count: 1 }])
  })

  it("counts the rows of the view for the conditions, without the condition of the field itself", async () => {
    // The samples with a blood test are S1 (female), S3 (male), S5 (no sex), and S7 (female).
    const searched = conditions({ values: [{ field: "sex", values: ["female"], noValue: false }], dataTypes: { ids: ["bloodTest"], mode: "sample" } })
    const counted = await withDatabase(CONFIG, ENTRIES, (database) => valueCounts(database, "samples", searched))
    expect(counted.dataTypes).toEqual([{ id: "16sSequencing", count: 0 }, { id: "metagenomeSequencing", count: 0 }, { id: "bloodTest", count: 2 }])
    expect(counted.fields[2]).toEqual({ field: "sex", values: [{ value: "female", count: 2 }, { value: "male", count: 1 }], selected: [{ value: "female", count: 2 }], noValue: 1 })
    expect(counted.fields[1]?.values?.filter((item) => item.count > 0)).toEqual([{ value: "S1", count: 1 }, { value: "S7", count: 1 }])
  })

  it("has no count of \"no value\" for a field that has a value in every sample, with any conditions", async () => {
    const searched = conditions({ ranges: [{ field: "age", min: 100, max: null }] })
    const counted = await withDatabase(CONFIG, ENTRIES.filter((entry) => entry.sampleId !== "S5"), (database) => valueCounts(database, "samples", searched))
    expect(counted.fields[2]).toEqual({ field: "sex", values: [{ value: "female", count: 0 }, { value: "male", count: 0 }], selected: [], noValue: null })
    const withS5 = await withDatabase(CONFIG, ENTRIES, (database) => valueCounts(database, "samples", searched))
    expect(withS5.fields[2]?.noValue).toBe(0)
  })

  it("lists every value of a field with the largest number of listed values, and no value of a field with one value more", async () => {
    expect(LISTED_VALUES).toBe(30)
    const searched = conditions({ values: [{ field: "patientId", values: ["P05", "P99"], noValue: false }] })
    const [full, over] = await Promise.all([30, 31].map((count) => withDatabase(CONFIG, patients(count), (database) => valueCounts(database, "patients", searched))))
    expect(full?.fields[0]?.values?.map((item) => item.value)).toEqual(patients(30).map((entry) => entry.patientId))
    expect(over?.fields[0]).toEqual({ field: "patientId", values: null, selected: [{ value: "P05", count: 1 }, { value: "P99", count: 0 }], noValue: null })
    expect(over?.fields[2]?.values).toEqual([{ value: "female", count: 1 }, { value: "male", count: 0 }])
  })
})

describe("viewResult", () => {
  it("returns the counts and the columns of the Patients view, with a row for each matching patient", async () => {
    const state: UrlState = { ...emptyState(), values: [{ field: "sex", values: ["female"], noValue: false }] }
    const { valueCounts: counted, ...result } = await withDatabase(CONFIG, ENTRIES, (database) => viewResult(database, "patients", state, first("patients"), []))
    expect(counted.fields.map((item) => item.field)).toEqual(["patientId", "sampleId", "sex"])
    // The counts next to the values use the conditions of the rows: the female patients are P1 and P4.
    expect(counted.dataTypes).toEqual([{ id: "16sSequencing", count: 2 }, { id: "metagenomeSequencing", count: 0 }, { id: "bloodTest", count: 2 }])
    expect(result).toEqual({
      view: "patients",
      counts: { patients: 2, samples: 4, allPatients: 4, allSamples: 7 },
      columns: [field("patientId"), field("sex"), field("age"), field("samplingDate")],
      page: 1,
      lastPage: 1,
      selectedNotMatching: 0,
      samplesOfSelectedPatients: null,
      rows: [
        { patientId: "P1", matchingSamples: 2, samples: 2, cells: [["P1"], ["female"], [30, 31], ["2019-06-01", "2020-03-01"]] },
        { patientId: "P4", matchingSamples: 2, samples: 2, cells: [["P4"], ["female"], [9, 30, 35], ["2018-05-05", "2020-01-01"]] },
      ],
    })
  })

  it("returns the counts and the columns of the Samples view, with a row for each matching sample", async () => {
    const state: UrlState = { ...emptyState(), ranges: [{ field: "age", min: 40, max: null }] }
    const { valueCounts: counted, ...result } = await withDatabase(CONFIG, ENTRIES, (database) => viewResult(database, "samples", state, first("samples"), []))
    expect(counted.dataTypes).toEqual([{ id: "16sSequencing", count: 1 }, { id: "metagenomeSequencing", count: 1 }, { id: "bloodTest", count: 1 }])
    expect(result).toEqual({
      view: "samples",
      counts: { patients: 1, samples: 2, allPatients: 4, allSamples: 7 },
      columns: [field("patientId"), field("sampleId"), field("sex"), field("age"), field("samplingDate")],
      page: 1,
      lastPage: 1,
      selectedNotMatching: 0,
      samplesOfSelectedPatients: null,
      rows: [
        { patientId: "P2", sampleId: "S3", cells: [["P2"], ["S3"], ["male"], [40], ["2021-01-15"]] },
        { patientId: "P2", sampleId: "S4", cells: [["P2"], ["S4"], ["male"], [41], ["2021-02-01"]] },
      ],
    })
  })

  it("has a cell for each given column, and uses the sort order of the view, and not of the other view", async () => {
    const columns: Column[] = [field("sampleId"), { kind: "availability", dataType: "bloodTest" }, { kind: "meta", dataType: "16sSequencing", key: "filepath" }]
    const state = withTable(
      withTable(emptyState(), "samples", { sort: { by: field("age"), descending: true } }),
      "patients",
      { sort: { by: { kind: "matchingSamples" }, descending: true } },
    )
    const [samples, patients] = await withDatabase(CONFIG, ENTRIES, async (database) => [
      await viewResult(database, "samples", state, columns, []),
      await viewResult(database, "patients", state, [], []),
    ])
    expect(samples.columns).toEqual(columns)
    expect(samples.rows.slice(0, 3)).toEqual([
      { patientId: "P2", sampleId: "S4", cells: [["S4"], false, []] },
      { patientId: "P2", sampleId: "S3", cells: [["S3"], true, ["/data/S3_1.fastq", "/data/S3_2.fastq"]] },
      { patientId: "P4", sampleId: "S6", cells: [["S6"], false, ["/data/S6.fastq"]] },
    ])
    expect(patients.columns).toEqual([])
    expect(patients.rows.map((row) => [row.patientId, row.cells])).toEqual([["P1", []], ["P2", []], ["P4", []], ["P3", []]])
  })

  it("applies the condition on the selected patients only in the Samples view, and only if the condition is active", async () => {
    const active: UrlState = { ...emptyState(), selectedPatients: true }
    const results = await withDatabase(CONFIG, ENTRIES, async (database) => ({
      samples: await viewResult(database, "samples", active, first("samples"), ["P1", "P3"]),
      none: await viewResult(database, "samples", active, first("samples"), []),
      patients: await viewResult(database, "patients", active, first("patients"), ["P1", "P3"]),
      inactive: await viewResult(database, "samples", emptyState(), first("samples"), ["P1", "P3"]),
    }))
    expect(results.samples.counts).toEqual({ patients: 2, samples: 3, allPatients: 4, allSamples: 7 })
    expect(results.samples.rows.map((row) => row.patientId)).toEqual(["P1", "P1", "P3"])
    expect(results.none.counts).toEqual({ patients: 0, samples: 0, allPatients: 4, allSamples: 7 })
    expect(results.none.rows).toEqual([])
    expect(results.patients.counts.patients).toBe(4)
    expect(results.inactive.counts.samples).toBe(7)
    // The counts next to the values use the same conditions as the rows.
    expect(results.samples.valueCounts.fields[2]).toMatchObject({ values: [{ value: "female", count: 2 }, { value: "male", count: 0 }], noValue: 1 })
    expect(results.patients.valueCounts.fields[2]).toMatchObject({ values: [{ value: "female", count: 2 }, { value: "male", count: 1 }], noValue: 1 })
  })

  it("counts the selected rows of the view that do not match the conditions of the view", async () => {
    const female: UrlState = { ...emptyState(), values: [{ field: "sex", values: ["female"], noValue: false }] }
    const [samples, patients, none] = await withDatabase(CONFIG, ENTRIES, async (database) => [
      await viewResult(database, "samples", female, [], [], ["S3", "S1", "S99"]),
      await viewResult(database, "patients", female, [], [], ["P3", "P1"]),
      await viewResult(database, "samples", female, [], []),
    ])
    expect([samples.selectedNotMatching, patients.selectedNotMatching, none.selectedNotMatching]).toEqual([2, 1, 0])
    // The selected rows are not a condition.
    expect(samples.counts.samples).toBe(4)
  })

  it("has the number of all samples of the selected patients, also of the samples that do not match, only with the condition on the selected patients", async () => {
    const state: UrlState = { ...emptyState(), selectedPatients: true, dataTypes: { ids: ["bloodTest"], mode: "sample" } }
    const results = await withDatabase(CONFIG, ENTRIES, async (database) => ({
      active: await viewResult(database, "samples", state, [], ["P1", "P4"]),
      noPatient: await viewResult(database, "samples", state, [], []),
      inactive: await viewResult(database, "samples", { ...state, selectedPatients: false }, [], ["P1", "P4"]),
      patients: await viewResult(database, "patients", state, [], ["P1", "P4"]),
    }))
    // P1 and P4 have two samples each, and one of the two samples has a blood test.
    expect([results.active.counts.samples, results.active.samplesOfSelectedPatients]).toEqual([2, 4])
    expect([results.noPatient.counts.samples, results.noPatient.samplesOfSelectedPatients]).toEqual([0, 0])
    expect(results.inactive.samplesOfSelectedPatients).toBeNull()
    expect(results.patients.samplesOfSelectedPatients).toBeNull()
  })

  it("returns the rows of the page, and the number of the last page", async () => {
    const pageOf = (page: number, pageSize: 10 | 30 = 10) => withDatabase(CONFIG, MANY, async (database) => {
      const result = await viewResult(database, "patients", withTable(emptyState(), "patients", { page, pageSize }), [], [])
      return { page: result.page, lastPage: result.lastPage, rows: result.rows.map((row) => row.patientId) }
    })
    expect(await pageOf(1)).toEqual({ page: 1, lastPage: 3, rows: ["P01", "P02", "P03", "P04", "P05", "P06", "P07", "P08", "P09", "P10"] })
    expect(await pageOf(2)).toEqual({ page: 2, lastPage: 3, rows: ["P11", "P12", "P13", "P14", "P15", "P16", "P17", "P18", "P19", "P20"] })
    expect(await pageOf(3)).toEqual({ page: 3, lastPage: 3, rows: ["P21", "P22", "P23", "P24", "P25"] })
    expect((await pageOf(1, 30)).lastPage).toBe(1)
    expect((await pageOf(1, 30)).rows).toHaveLength(25)
  })

  it("counts the pages of the Patients view from the patients, and the pages of the Samples view from the samples", async () => {
    // 4 patients with 3 samples each.
    const entries = Array.from({ length: 12 }, (_, index) => ({ patientId: `P${index % 4}`, sampleId: `S${String(index).padStart(2, "0")}`, dataType: "bloodTest" }))
    const state = withTable(withTable(emptyState(), "patients", { page: 2, pageSize: 10 }), "samples", { page: 2, pageSize: 10 })
    const [patients, samples] = await withDatabase(CONFIG, entries, async (database) => [
      await viewResult(database, "patients", state, [], []),
      await viewResult(database, "samples", state, [], []),
    ])
    expect([patients.page, patients.lastPage, patients.rows.length]).toEqual([1, 1, 4])
    expect([samples.page, samples.lastPage, samples.rows.length]).toEqual([2, 2, 2])
  })

  it("has one page for a number of rows that fills the pages exactly", async () => {
    const result = await withDatabase(CONFIG, MANY.slice(0, 20), (database) => viewResult(database, "samples", withTable(emptyState(), "samples", { page: 2, pageSize: 10 }), first("samples"), []))
    expect([result.page, result.lastPage, result.rows.length]).toEqual([2, 2, 10])
  })

  it("returns the last page for a page after the last page, also for the largest number", async () => {
    const pageOf = (page: number) => withDatabase(CONFIG, MANY, async (database) => {
      const result = await viewResult(database, "samples", withTable(emptyState(), "samples", { page, pageSize: 10 }), [], [])
      if (result.view !== "samples") throw new Error(result.view)
      return { page: result.page, rows: result.rows.map((row) => row.sampleId) }
    })
    expect(await pageOf(4)).toEqual({ page: 3, rows: ["S21", "S22", "S23", "S24", "S25"] })
    expect(await pageOf(Number.MAX_SAFE_INTEGER)).toEqual({ page: 3, rows: ["S21", "S22", "S23", "S24", "S25"] })
  })

  it("has one page without a row if no row matches the conditions", async () => {
    const state: UrlState = { ...withTable(emptyState(), "patients", { page: 5 }), ranges: [{ field: "age", min: 100, max: null }] }
    const result = await withDatabase(CONFIG, MANY, (database) => viewResult(database, "patients", state, first("patients"), []))
    expect([result.page, result.lastPage, result.rows, result.counts.patients]).toEqual([1, 1, [], 0])
  })
})

describe("loadView", () => {
  it("answers with the config file, the meta fields, the state of the URL, and the result", async () => {
    await load()
    const { httpStatus, data } = await loadView(file, "samples", new URLSearchParams("v.sex=male&s.size=10"), NO_COLUMNS)
    expect(httpStatus).toBe(200)
    if (data.status !== "ready") throw new Error(data.status)
    expect(data.view).toBe("samples")
    expect(data.config).toEqual(CONFIG)
    expect(data.metaFields).toEqual([{ dataType: "16sSequencing", keys: ["filepath"] }, { dataType: "bloodTest", keys: ["IgE"] }])
    expect(data.state).toEqual({ ...withTable(emptyState(), "samples", { pageSize: 10 }), values: [{ field: "sex", values: ["male"], noValue: false }] })
    expect(data.result.counts).toEqual({ patients: 1, samples: 2, allPatients: 4, allSamples: 7 })
    expect(data.result.rows.map((row) => row.patientId)).toEqual(["P2", "P2"])
    // A request of a browser without stored columns gets the default columns of the view.
    expect(data.result.columns).toEqual(first("samples"))
  })

  it("answers with the default columns of the view of the request for a browser without stored columns", async () => {
    await load()
    const patients = await loadView(file, "patients", new URLSearchParams(), NO_COLUMNS)
    // The Patients view has no column sampleId.
    expect(patients.data).toMatchObject({ result: { columns: [field("patientId"), field("sex"), field("age"), field("samplingDate")] } })
    const samples = await loadView(file, "samples", new URLSearchParams(), NO_COLUMNS)
    expect(samples.data).toMatchObject({ result: { columns: [field("patientId"), field("sampleId"), field("sex"), field("age"), field("samplingDate")] } })
  })

  it("answers with the columns of the body of the request, in the order of the columns of a table", async () => {
    await load()
    const columns = ["m:[\"bloodTest\",\"IgE\"]", "f:sex", "a:bloodTest"]
    const { httpStatus, data } = await loadView(file, "samples", new URLSearchParams("v.sex=male"), { columns, ...NO_SELECTION })
    expect(httpStatus).toBe(200)
    if (data.status !== "ready" || data.result.view !== "samples") throw new Error(data.status)
    expect(data.result.columns).toEqual([field("sex"), { kind: "availability", dataType: "bloodTest" }, { kind: "meta", dataType: "bloodTest", key: "IgE" }])
    expect(data.result.rows).toEqual([
      { patientId: "P2", sampleId: "S3", cells: [["male"], true, ["10"]] },
      { patientId: "P2", sampleId: "S4", cells: [["male"], false, []] },
    ])
  })

  it("uses the columns of the body for the view of the request, and has no column for the choice of no column", async () => {
    await load()
    const patients = await loadView(file, "patients", new URLSearchParams(), { columns: ["f:sampleId"], ...NO_SELECTION })
    expect(patients.data).toMatchObject({ result: { columns: [field("sampleId")], rows: [{ patientId: "P1", cells: [["S1", "S2"]] }, {}, {}, {}] } })
    const none = await loadView(file, "samples", new URLSearchParams("v.sex=male"), { columns: [], ...NO_SELECTION })
    expect(none.data).toMatchObject({ result: { columns: [], rows: [{ sampleId: "S3", cells: [] }, { sampleId: "S4", cells: [] }] } })
  })

  it("ignores a column of the body that the data do not have, and answers with the status 200, because the columns come from the storage of a browser", async () => {
    await load()
    const columns = ["f:height", "f:sex", "f:dataType", "a:microbiome", "n", "m:[\"bloodTest\",\"filepath\"]", ""]
    const { httpStatus, data } = await loadView(file, "samples", new URLSearchParams(), { columns, ...NO_SELECTION })
    expect(httpStatus).toBe(200)
    expect(data).toMatchObject({ status: "ready", result: { columns: [field("sex")] } })
    const unknown = await loadView(file, "samples", new URLSearchParams(), { columns: ["f:height"], ...NO_SELECTION })
    expect(unknown).toMatchObject({ httpStatus: 200, data: { result: { columns: [] } } })
  })

  it("answers with the status 400 and the problems for a URL with a part that the data do not have", async () => {
    await load()
    expect(await loadView(file, "patients", new URLSearchParams("v.height=1&p.page=0"), NO_COLUMNS)).toEqual({
      httpStatus: 400,
      data: { status: "invalidUrl", view: "patients", problems: ["The data have no field \"height\".", "\"0\" is not the number of a page."] },
    })
  })

  it("shows a column of a meta field only while the loaded data entries have the meta field", async () => {
    const body = { columns: ["m:[\"bloodTest\",\"IgE\"]"], ...NO_SELECTION }
    await load([{ patientId: "P1", sampleId: "S1", dataType: "bloodTest" }])
    expect(await loadView(file, "samples", new URLSearchParams(), body)).toMatchObject({ httpStatus: 200, data: { result: { columns: [] } } })
    await load()
    expect((await loadView(file, "samples", new URLSearchParams(), body)).data).toMatchObject({ result: { columns: [{ kind: "meta", dataType: "bloodTest", key: "IgE" }] } })
  })

  it("answers with the status 400 for a sort order by a meta field that the loaded data entries do not have", async () => {
    await load([{ patientId: "P1", sampleId: "S1", dataType: "bloodTest" }])
    const sorted = new URLSearchParams({ "s.sort": "m:[\"bloodTest\",\"IgE\"]" })
    expect((await loadView(file, "samples", sorted, NO_COLUMNS)).httpStatus).toBe(400)
    await load()
    expect((await loadView(file, "samples", sorted, NO_COLUMNS)).httpStatus).toBe(200)
  })

  it("answers with the status 503 if no load command finished", async () => {
    expect(await loadView(file, "patients", new URLSearchParams(), NO_COLUMNS)).toEqual({ httpStatus: 503, data: { status: "missing", view: "patients" } })
  })

  it("answers with the status 503 for a database file of another format", async () => {
    await load()
    const instance = await DuckDBInstance.create(databasePath)
    const connection = await instance.connect()
    await connection.run("UPDATE load SET format = 0")
    connection.closeSync()
    instance.closeSync()
    expect(await loadView(file, "samples", new URLSearchParams(), NO_COLUMNS)).toEqual({ httpStatus: 503, data: { status: "otherFormat", view: "samples" } })
  })

  it("answers with the samples of the selected patients of the body for the active condition on the selected patients", async () => {
    await load()
    const active = new URLSearchParams("selected=1")
    const withIds = await loadView(file, "samples", active, { columns: ["f:sampleId"], selectedPatients: ["P2", "P4"], selectedRows: [] })
    expect(withIds.httpStatus).toBe(200)
    expect(withIds.data).toMatchObject({ status: "ready", state: { selectedPatients: true }, result: { counts: { patients: 2, samples: 4 } } })
    expect(withIds.data).toMatchObject({ result: { rows: [{ sampleId: "S3" }, { sampleId: "S4" }, { sampleId: "S6" }, { sampleId: "S7" }] } })
    // The condition joins the other conditions: the male patient of the two patients is P2.
    const male = await loadView(file, "samples", new URLSearchParams("selected=1&v.sex=male"), { columns: null, selectedPatients: ["P1", "P2"], selectedRows: [] })
    expect(male.data).toMatchObject({ result: { counts: { patients: 1, samples: 2 } } })
  })

  it("answers with no sample for the active condition on the selected patients if the body has no selected patient", async () => {
    await load()
    const { httpStatus, data } = await loadView(file, "samples", new URLSearchParams("selected=1"), NO_COLUMNS)
    expect(httpStatus).toBe(200)
    expect(data).toMatchObject({ status: "ready", state: { selectedPatients: true }, result: { counts: { patients: 0, samples: 0, allPatients: 4, allSamples: 7 }, rows: [] } })
  })

  it("does not use the selected patients of the body without the active condition, and in the Patients view", async () => {
    await load()
    const body = { columns: null, selectedPatients: ["P2"], selectedRows: [] }
    expect((await loadView(file, "samples", new URLSearchParams(), body)).data).toMatchObject({ status: "ready", result: { counts: { samples: 7 } } })
    expect((await loadView(file, "patients", new URLSearchParams("selected=1"), body)).data).toMatchObject({ status: "ready", result: { counts: { patients: 4 } } })
  })

  it("answers with the number of the selected rows of the body that do not match the conditions of the URL", async () => {
    await load()
    const body = { ...NO_COLUMNS, selectedRows: ["S1", "S3", "S4"] }
    expect((await loadView(file, "samples", new URLSearchParams("v.sex=female"), body)).data).toMatchObject({ result: { selectedNotMatching: 2, counts: { samples: 4 } } })
    expect((await loadView(file, "samples", new URLSearchParams("v.sex=female"), NO_COLUMNS)).data).toMatchObject({ result: { selectedNotMatching: 0 } })
    // The selected rows of the body are not the selected patients of the condition.
    expect((await loadView(file, "samples", new URLSearchParams("selected=1"), { columns: null, selectedPatients: ["P2"], selectedRows: ["S1", "S3"] })).data).toMatchObject({ result: { selectedNotMatching: 1, samplesOfSelectedPatients: 2 } })
  })

  it("ignores a selected patient that the data do not have", async () => {
    await load()
    const { data } = await loadView(file, "samples", new URLSearchParams("selected=1"), { columns: null, selectedPatients: ["P0", "P3", "p1"], selectedRows: [] })
    expect(data).toMatchObject({ status: "ready", result: { counts: { patients: 1, samples: 1 } } })
  })

  it("does not keep a replaced database file open after a request, also after a request with a problem", async () => {
    await load()
    await loadView(file, "patients", new URLSearchParams(), NO_COLUMNS)
    await loadView(file, "patients", new URLSearchParams("v.height=1"), NO_COLUMNS)
    await loadValues(file, new URLSearchParams("view=samples&field=sex&text=m"), NO_SELECTION)
    await loadValues(file, new URLSearchParams("view=samples&field=age"), NO_SELECTION)
    await loadMatchingIds(file, "samples", new URLSearchParams("v.sex=male"), NO_SELECTION)
    await loadMatchingIds(file, "samples", new URLSearchParams("v.height=1"), NO_SELECTION)
    await expect(loadView(file, "samples", new URLSearchParams("selected=1"), { columns: null, selectedPatients: ["\uD800"], selectedRows: [] })).resolves.toMatchObject({ httpStatus: 200 })
    await load(MANY)
    const { data } = await loadView(file, "patients", new URLSearchParams(), NO_COLUMNS)
    expect(data).toMatchObject({ status: "ready", result: { counts: { allPatients: 25 } } })
    expect(openFiles(dir)).toEqual([databasePath])
  })
})

describe("loadValues", () => {
  const request = (query: string, selectedPatients: readonly string[] = []) => loadValues(file, new URLSearchParams(query), { selectedPatients })

  it("answers with the values of the field that contain the text, and with the counts for the view and the conditions of the URL", async () => {
    await load()
    // The samples with a 16S sequencing are S2 and S6 (female), and S3 (male).
    expect(await request("view=samples&field=sex&text=MALE&dt=16sSequencing")).toEqual({
      httpStatus: 200,
      data: { status: "ready", field: "sex", text: "MALE", values: { values: [{ value: "female", count: 2 }, { value: "male", count: 1 }], total: 2, selected: [], noValue: 0 } },
    })
    const inPatients = await request("view=patients&field=sex&text=fe&v.sex=male")
    expect(inPatients.data).toEqual({ status: "ready", field: "sex", text: "fe", values: { values: [{ value: "female", count: 2 }], total: 1, selected: [{ value: "male", count: 1 }], noValue: 1 } })
  })

  it("answers with every value for a request without a text, and with no value for a text that no value contains", async () => {
    await load()
    expect((await request("view=samples&field=sampleId")).data).toMatchObject({ status: "ready", text: "", values: { total: 7 } })
    expect((await request("view=samples&field=sampleId&text=x")).data).toMatchObject({ status: "ready", text: "x", values: { values: [], total: 0 } })
  })

  it("answers with the first values up to the largest number of listed values, and with the number of all values that contain the text", async () => {
    await load(patients(45))
    const { data } = await request("view=patients&field=patientId&text=p")
    if (data.status !== "ready") throw new Error(data.status)
    expect(data.values.total).toBe(45)
    expect(data.values.values.map((item) => item.value)).toEqual(patients(30).map((entry) => entry.patientId))
    // P04, P14, P24, P34, and the six patients from P40 to P45.
    expect((await request("view=patients&field=patientId&text=4")).data).toMatchObject({ values: { total: 10 } })
  })

  it.each([
    ["field=sex", ["null is not a view."]],
    ["view=patient&field=sex", ["\"patient\" is not a view."]],
    ["view=samples", ["The data have no field null with a list of values."]],
    ["view=samples&field=height", ["The data have no field \"height\" with a list of values."]],
    ["view=samples&field=age", ["The data have no field \"age\" with a list of values."]],
    ["view=samples&field=dataType", ["The data have no field \"dataType\" with a list of values."]],
    ["view=all&field=age", ["\"all\" is not a view.", "The data have no field \"age\" with a list of values."]],
    ["view=samples&field=sex&v.height=1", ["The data have no field \"height\"."]],
  ])("answers with the status 400 and the problems for the query %s", async (query, problems) => {
    await load()
    expect(await request(query)).toEqual({ httpStatus: 400, data: { status: "invalidUrl", problems } })
  })

  it("answers with the status 503 if no load command finished", async () => {
    expect(await request("view=samples&field=sex")).toEqual({ httpStatus: 503, data: { status: "missing" } })
  })

  it("counts the samples of the selected patients of the body for the active condition on the selected patients, and only in the Samples view", async () => {
    await load()
    // P1 has two samples, and P3 has one sample without a sex.
    expect((await request("view=samples&field=sex&selected=1", ["P1", "P3"])).data).toMatchObject({ values: { values: [{ value: "female", count: 2 }, { value: "male", count: 0 }], noValue: 1 } })
    expect((await request("view=patients&field=sex&selected=1", ["P1", "P3"])).data).toMatchObject({ values: { values: [{ value: "female", count: 2 }, { value: "male", count: 1 }] } })
    expect((await request("view=samples&field=sex", ["P1"])).data).toMatchObject({ values: { values: [{ value: "female", count: 4 }, { value: "male", count: 2 }] } })
  })

  it("counts no sample for the active condition on the selected patients if the body has no selected patient", async () => {
    await load()
    expect((await request("view=samples&field=sex&selected=1")).data).toEqual({
      status: "ready",
      field: "sex",
      text: "",
      values: { values: [{ value: "female", count: 0 }, { value: "male", count: 0 }], total: 2, selected: [], noValue: 0 },
    })
  })
})

describe("loadMatchingIds", () => {
  const request = (view: View, query: string, selectedPatients: readonly string[] = []) => loadMatchingIds(file, view, new URLSearchParams(query), { selectedPatients })

  it("answers with the ids of every row of the view that matches the conditions of the URL: patients for the Patients view, and samples for the Samples view", async () => {
    await load()
    expect(await request("patients", "")).toEqual({ httpStatus: 200, data: { status: "ready", ids: ["P1", "P2", "P3", "P4"] } })
    expect(await request("samples", "")).toEqual({ httpStatus: 200, data: { status: "ready", ids: ["S1", "S2", "S3", "S4", "S5", "S6", "S7"] } })
    // The samples with a blood test are S1, S3, S5, and S7. The female samples of them are S1 and S7.
    expect((await request("samples", "dt=bloodTest&v.sex=female")).data).toEqual({ status: "ready", ids: ["S1", "S7"] })
    expect((await request("patients", "dt=bloodTest&v.sex=female")).data).toEqual({ status: "ready", ids: ["P1", "P4"] })
    expect((await request("patients", "min.age=100")).data).toEqual({ status: "ready", ids: [] })
  })

  it("answers with the ids of the rows of every page, and not only of the page of the URL", async () => {
    await load(MANY)
    const { data } = await request("patients", "p.size=10&p.page=2&min.age=3")
    expect(data).toEqual({ status: "ready", ids: MANY.slice(2).map((entry) => entry.patientId) })
    expect((await request("samples", "s.size=10&s.page=3")).data).toMatchObject({ ids: MANY.map((entry) => entry.sampleId) })
  })

  it("answers with the samples of the selected patients of the body for the active condition on the selected patients, and only in the Samples view", async () => {
    await load()
    expect((await request("samples", "selected=1", ["P4", "P1"])).data).toEqual({ status: "ready", ids: ["S1", "S2", "S6", "S7"] })
    expect((await request("samples", "selected=1&dt=bloodTest", ["P4", "P1"])).data).toEqual({ status: "ready", ids: ["S1", "S7"] })
    expect((await request("samples", "selected=1")).data).toEqual({ status: "ready", ids: [] })
    expect((await request("samples", "", ["P4"])).data).toMatchObject({ ids: ["S1", "S2", "S3", "S4", "S5", "S6", "S7"] })
    expect((await request("patients", "selected=1", ["P4"])).data).toEqual({ status: "ready", ids: ["P1", "P2", "P3", "P4"] })
  })

  it("answers with the status 400 and the problems for a URL with a part that the data do not have", async () => {
    await load()
    expect(await request("samples", "v.height=1")).toEqual({ httpStatus: 400, data: { status: "invalidUrl", problems: ["The data have no field \"height\"."] } })
  })

  it("answers with the status 503 if no load command finished", async () => {
    expect(await request("patients", "")).toEqual({ httpStatus: 503, data: { status: "missing" } })
  })
})

describe("loadTsv", () => {
  /** The body of a request for all matching rows of a browser without stored columns, changed in the given parts. */
  const body = (changed: Partial<TsvBody> = {}): TsvBody => ({ columns: null, selectedPatients: [], rows: null, time: "2026-12-30T093005", ...changed })

  /** The file of the answer to a request. The test fails for an answer without a file. */
  async function fileOf(view: View, query: string, changed: Partial<TsvBody> = {}, from: DatabaseFile = file): Promise<ReadableStream<Uint8Array>> {
    const { httpStatus, data } = await loadTsv(from, view, new URLSearchParams(query), body(changed))
    if (data.status !== "ready") throw new Error(data.status)
    expect(httpStatus).toBe(200)
    return data.file
  }

  /** The text of the bytes of a file. A decoder removes a byte order mark by default, and the test checks the byte order mark. */
  async function decoded(exported: ReadableStream<Uint8Array>): Promise<string> {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await new Response(exported).arrayBuffer())
  }

  /** The text of the file of the answer to a request. */
  async function textOf(view: View, query: string, changed: Partial<TsvBody> = {}): Promise<string> {
    return decoded(await fileOf(view, query, changed))
  }

  /** The lines of the file after the first line. */
  async function linesOf(view: View, query: string, changed: Partial<TsvBody> = {}): Promise<string[]> {
    return (await textOf(view, query, changed)).split("\n").slice(1, -1)
  }

  /** 5000 samples `S0000` to `S4999`. Each sample has a patient of its own, so the samples are in the default order. An export of 5000 rows has three parts. */
  const MANY_SAMPLES = Array.from({ length: 5000 }, (_, index) => {
    const number = String(index).padStart(4, "0")
    return { patientId: `P${number}`, sampleId: `S${number}`, dataType: "bloodTest" }
  })

  /** Waits until the work that is ready to run has run. */
  const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20))

  /**
   * The database file of the test, with a count of the parts that an export read, and
   * with a count of the releases. With `failAt`, the read of the part with that number
   * fails, as a database file on a disk that fails.
   */
  function watched(failAt: number | null = null): { file: DatabaseFile, parts: () => number, releases: () => number } {
    let parts = 0
    let releases = 0
    const watchedFile: DatabaseFile = {
      close: file.close,
      open: async () => {
        const opened = await file.open()
        if (opened.status !== "ready") return opened
        const stream: Database["stream"] = async function* (...query) {
          for await (const rows of opened.database.stream(...query)) {
            parts += 1
            if (parts === failAt) throw new Error("The disk failed.")
            yield rows
          }
        }
        return {
          status: "ready",
          database: { ...opened.database, stream },
          release: () => {
            releases += 1
            opened.release()
          },
        }
      },
    }
    return { file: watchedFile, parts: () => parts, releases: () => releases }
  }

  it("answers with the file of all samples that match the conditions of the URL, with the columns of the body, in the sort order of the Samples view", async () => {
    await load()
    // The female samples are S1 with the age 30, S2 with 31, S6 with 30 and 35, and S7 with 9. The descending order uses the largest age.
    const text = await textOf("samples", "v.sex=female&s.sort=f%3Aage&s.desc=1&p.sort=n", { columns: ["a:bloodTest", "f:age", "f:sampleId"] })
    expect(text).toBe("\uFEFFsampleId\tage\tbloodTest\nS6\t30, 35\tfalse\nS2\t31\tfalse\nS1\t30\ttrue\nS7\t9\ttrue\n")
  })

  it("answers with the file of all patients with a matching sample, in the sort order of the Patients view", async () => {
    await load()
    // The samples with an age of 30 or more are S1 and S2 of P1, S3 and S4 of P2, and S6 of P4.
    const text = await textOf("patients", "min.age=30&p.sort=n&s.sort=f%3Aage&s.desc=1", { columns: ["f:patientId", "f:sex"] })
    expect(text).toBe("\uFEFFpatientId\tsex\nP4\tfemale\nP1\tfemale\nP2\tmale\n")
  })

  it("answers with the rows of every page, and not only of the page of the URL", async () => {
    await load(MANY)
    expect(await linesOf("patients", "p.size=10&p.page=2&min.age=3", { columns: ["f:patientId"] })).toEqual(MANY.slice(2).map((entry) => entry.patientId))
  })

  it("has the default columns of the view for a browser without stored columns, and ignores a column that the data do not have", async () => {
    await load()
    expect((await textOf("patients", "")).split("\n")[0]).toBe("\uFEFFpatientId\tsex\tage\tsamplingDate")
    expect((await textOf("samples", "")).split("\n")[0]).toBe("\uFEFFpatientId\tsampleId\tsex\tage\tsamplingDate")
    expect(await textOf("patients", "", { columns: ["f:height", "f:sex", "m:[\"bloodTest\",\"none\"]", "n"] })).toBe("\uFEFFsex\nfemale\nmale\n\nfemale\n")
  })

  it("has a column of a meta field, with the values of the samples of the row", async () => {
    await load()
    const text = await textOf("patients", "", { columns: ["f:patientId", "m:[\"16sSequencing\",\"filepath\"]"] })
    expect(text).toBe("\uFEFFpatientId\t16sSequencing: filepath\nP1\t/data/S2.fastq\nP2\t/data/S3_1.fastq, /data/S3_2.fastq\nP3\t\nP4\t/data/S6.fastq\n")
  })

  it("answers with only the selected rows of the body, also a row that does not match the conditions, in the sort order of the URL", async () => {
    await load()
    // S1 is a female sample, and the data have no sample S0.
    expect(await linesOf("samples", "v.sex=male&s.sort=f%3AsampleId&s.desc=1", { columns: ["f:sampleId", "f:sex"], rows: ["S1", "S4", "S0"] })).toEqual(["S4\tmale", "S1\tfemale"])
    expect(await linesOf("patients", "v.sex=male", { columns: ["f:patientId"], rows: ["P3", "P1"] })).toEqual(["P1", "P3"])
  })

  it("answers with a file without a row for selected rows without an id, and not with all matching rows", async () => {
    await load()
    expect(await textOf("samples", "", { columns: ["f:sampleId"], rows: [] })).toBe("\uFEFFsampleId\n")
  })

  it("has the samples of the selected patients of the body for the active condition on the selected patients, and only in the Samples view", async () => {
    await load()
    const columns = ["f:sampleId"]
    expect(await linesOf("samples", "selected=1", { columns, selectedPatients: ["P4", "P2"] })).toEqual(["S3", "S4", "S6", "S7"])
    expect(await linesOf("samples", "selected=1&dt=bloodTest", { columns, selectedPatients: ["P4", "P2"] })).toEqual(["S3", "S7"])
    expect(await linesOf("samples", "selected=1", { columns })).toEqual([])
    expect(await linesOf("samples", "", { columns, selectedPatients: ["P4"] })).toEqual(["S1", "S2", "S3", "S4", "S5", "S6", "S7"])
    expect(await linesOf("patients", "selected=1", { columns: ["f:patientId"], selectedPatients: ["P4"] })).toEqual(["P1", "P2", "P3", "P4"])
    // The selected rows do not have to match the conditions, so a selected sample of another patient is in the file.
    expect(await linesOf("samples", "selected=1", { columns, selectedPatients: ["P4"], rows: ["S1", "S7"] })).toEqual(["S1", "S7"])
  })

  it("answers with the status 400 and the problems for a URL with a part that the data do not have", async () => {
    await load()
    expect(await loadTsv(file, "samples", new URLSearchParams("v.height=1"), body())).toEqual({ httpStatus: 400, data: { status: "invalidUrl", problems: ["The data have no field \"height\"."] } })
    expect((await loadTsv(file, "samples", new URLSearchParams("s.sort=n"), body())).httpStatus).toBe(400)
  })

  it("answers with the status 503 if no load command finished", async () => {
    expect(await loadTsv(file, "patients", new URLSearchParams(), body())).toEqual({ httpStatus: 503, data: { status: "missing" } })
  })

  it("reads the next part of the export only after the caller reads a part, so that a slow download does not fill the memory", async () => {
    await load(MANY_SAMPLES)
    const database = watched()
    const reader = (await fileOf("samples", "", { columns: ["f:sampleId"] }, database.file)).getReader()
    await settled()
    // The answer comes after the first part.
    expect(database.parts()).toBe(1)
    const first = new TextDecoder("utf-8", { ignoreBOM: true }).decode((await reader.read()).value)
    expect(first.startsWith("\uFEFFsampleId\nS0000\n")).toBe(true)
    // The first part does not have every row.
    expect(first.endsWith("\nS4999\n")).toBe(false)
    // The read of the first part starts the read of the second part from the database file.
    await expect.poll(database.parts).toBe(2)
    await settled()
    expect(database.parts()).toBe(2)
    expect(database.releases()).toBe(0)
    await reader.cancel()
  })

  it("reads the data of the request to the end after a load command replaces the database file, and then does not keep the replaced file open", async () => {
    await load(MANY_SAMPLES)
    const database = watched()
    const exported = await fileOf("samples", "", { columns: ["f:sampleId"] }, database.file)
    await load()
    // The next request opens the new file. The export still reads the replaced file.
    expect((await loadView(file, "samples", new URLSearchParams(), NO_COLUMNS)).data).toMatchObject({ result: { counts: { allSamples: 7 } } })
    expect(openFiles(dir)).toEqual([databasePath, `${databasePath} (deleted)`])
    expect(database.releases()).toBe(0)

    expect((await decoded(exported)).split("\n").slice(1, -1)).toEqual(MANY_SAMPLES.map((entry) => entry.sampleId))
    expect(database.releases()).toBe(1)
    expect(openFiles(dir)).toEqual([databasePath])
  })

  it("stops the export, and does not keep a replaced database file open, after the caller cancels the file before the last part", async () => {
    await load(MANY_SAMPLES)
    const database = watched()
    const reader = (await fileOf("samples", "", { columns: ["f:sampleId"] }, database.file)).getReader()
    await reader.read()
    await load()
    await loadView(file, "samples", new URLSearchParams(), NO_COLUMNS)
    expect(openFiles(dir)).toEqual([databasePath, `${databasePath} (deleted)`])

    await reader.cancel()
    expect(database.releases()).toBe(1)
    expect(openFiles(dir)).toEqual([databasePath])
    // The export has three parts, and the caller read one part.
    expect(database.parts()).toBeLessThan(3)
  })

  it("does not keep a replaced database file open after the caller cancels a file that the caller did not read, which is a download that stops before its first part", async () => {
    await load(MANY_SAMPLES)
    const database = watched()
    const exported = await fileOf("samples", "", { columns: ["f:sampleId"] }, database.file)
    await exported.cancel()
    expect(database.releases()).toBe(1)
    await load()
    await loadView(file, "samples", new URLSearchParams(), NO_COLUMNS)
    expect(openFiles(dir)).toEqual([databasePath])
  })

  it("releases the database file one time, also if the caller cancels the file while the export reads a part", async () => {
    await load(MANY_SAMPLES)
    const database = watched()
    const reader = (await fileOf("samples", "", { columns: ["f:sampleId"] }, database.file)).getReader()
    // The read of the first part starts the read of the second part from the database file.
    await reader.read()
    await Promise.all([reader.cancel(), reader.cancel()])
    await settled()
    expect(database.releases()).toBe(1)
  })

  it("fails without a file, and releases the database file, if the query fails before the first part", async () => {
    await load(MANY_SAMPLES)
    const database = watched(1)
    await expect(loadTsv(database.file, "samples", new URLSearchParams(), body())).rejects.toThrow("The disk failed.")
    expect(database.releases()).toBe(1)
    await load()
    await loadView(file, "samples", new URLSearchParams(), NO_COLUMNS)
    expect(openFiles(dir)).toEqual([databasePath])
  })

  it("ends the file with the failure, and releases the database file, if the query fails after the first part", async () => {
    await load(MANY_SAMPLES)
    const database = watched(2)
    const exported = await fileOf("samples", "", { columns: ["f:sampleId"] }, database.file)
    await expect(new Response(exported).text()).rejects.toThrow("The disk failed.")
    expect(database.releases()).toBe(1)
  })

  it("does not keep a replaced database file open after a request with a problem", async () => {
    await load()
    const database = watched()
    expect((await loadTsv(database.file, "samples", new URLSearchParams("v.height=1"), body())).httpStatus).toBe(400)
    expect(database.releases()).toBe(1)
    await load(MANY)
    await loadView(file, "patients", new URLSearchParams(), NO_COLUMNS)
    expect(openFiles(dir)).toEqual([databasePath])
  })
})
