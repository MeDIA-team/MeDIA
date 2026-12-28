import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { DuckDBInstance } from "@duckdb/node-api"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { exampleConfig } from "../data-files/_config"
import { openFiles } from "../database/_database"
import { loadFiles } from "../database/load.server"
import { databaseFile, type DatabaseFile } from "../database/open.server"

import { withDatabase } from "./_database"
import { ENTRIES } from "./_example"
import type { Column } from "./conditions"
import { emptyState, withTable, type UrlState } from "./state"
import { loadView, viewResult } from "./view.server"

const CONFIG = exampleConfig()
const field = (id: string): Column => ({ kind: "field", field: id })

/** 25 patients `P01` to `P25`. The patient `P<n>` has the age `n` and one sample `S<n>`. */
const MANY = Array.from({ length: 25 }, (_, index) => {
  const number = String(index + 1).padStart(2, "0")
  return { patientId: `P${number}`, sampleId: `S${number}`, dataType: "bloodTest", age: index + 1 }
})

describe("viewResult", () => {
  it("returns the counts and the default columns of the Patients view, with a row for each matching patient", async () => {
    const state: UrlState = { ...emptyState(), values: [{ field: "sex", values: ["female"], noValue: false }] }
    expect(await withDatabase(CONFIG, ENTRIES, (database) => viewResult(database, "patients", state, []))).toEqual({
      view: "patients",
      counts: { patients: 2, samples: 4, allPatients: 4, allSamples: 7 },
      columns: [field("patientId"), field("sex"), field("age"), field("samplingDate")],
      page: 1,
      lastPage: 1,
      rows: [
        { patientId: "P1", matchingSamples: 2, samples: 2, cells: [["P1"], ["female"], [30, 31], ["2019-06-01", "2020-03-01"]] },
        { patientId: "P4", matchingSamples: 2, samples: 2, cells: [["P4"], ["female"], [9, 30, 35], ["2018-05-05", "2020-01-01"]] },
      ],
    })
  })

  it("returns the counts and the default columns of the Samples view, with a row for each matching sample", async () => {
    const state: UrlState = { ...emptyState(), ranges: [{ field: "age", min: 40, max: null }] }
    expect(await withDatabase(CONFIG, ENTRIES, (database) => viewResult(database, "samples", state, []))).toEqual({
      view: "samples",
      counts: { patients: 1, samples: 2, allPatients: 4, allSamples: 7 },
      columns: [field("patientId"), field("sampleId"), field("sex"), field("age"), field("samplingDate")],
      page: 1,
      lastPage: 1,
      rows: [
        { patientId: "P2", sampleId: "S3", cells: [["P2"], ["S3"], ["male"], [40], ["2021-01-15"]] },
        { patientId: "P2", sampleId: "S4", cells: [["P2"], ["S4"], ["male"], [41], ["2021-02-01"]] },
      ],
    })
  })

  it("uses the chosen columns and the sort order of the view, and not of the other view", async () => {
    const columns: Column[] = [field("sampleId"), { kind: "availability", dataType: "bloodTest" }, { kind: "meta", dataType: "16sSequencing", key: "filepath" }]
    const state = withTable(
      withTable(emptyState(), "samples", { columns, sort: { by: field("age"), descending: true } }),
      "patients",
      { columns: [], sort: { by: { kind: "matchingSamples" }, descending: true } },
    )
    const [samples, patients] = await withDatabase(CONFIG, ENTRIES, async (database) => [
      await viewResult(database, "samples", state, []),
      await viewResult(database, "patients", state, []),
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
      samples: await viewResult(database, "samples", active, ["P1", "P3"]),
      none: await viewResult(database, "samples", active, []),
      patients: await viewResult(database, "patients", active, ["P1", "P3"]),
      inactive: await viewResult(database, "samples", emptyState(), ["P1", "P3"]),
    }))
    expect(results.samples.counts).toEqual({ patients: 2, samples: 3, allPatients: 4, allSamples: 7 })
    expect(results.samples.rows.map((row) => row.patientId)).toEqual(["P1", "P1", "P3"])
    expect(results.none.counts).toEqual({ patients: 0, samples: 0, allPatients: 4, allSamples: 7 })
    expect(results.none.rows).toEqual([])
    expect(results.patients.counts.patients).toBe(4)
    expect(results.inactive.counts.samples).toBe(7)
  })

  it("returns the rows of the page, and the number of the last page", async () => {
    const pageOf = (page: number, pageSize: 10 | 30 = 10) => withDatabase(CONFIG, MANY, async (database) => {
      const result = await viewResult(database, "patients", withTable(emptyState(), "patients", { page, pageSize, columns: [] }), [])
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
      await viewResult(database, "patients", state, []),
      await viewResult(database, "samples", state, []),
    ])
    expect([patients.page, patients.lastPage, patients.rows.length]).toEqual([1, 1, 4])
    expect([samples.page, samples.lastPage, samples.rows.length]).toEqual([2, 2, 2])
  })

  it("has one page for a number of rows that fills the pages exactly", async () => {
    const result = await withDatabase(CONFIG, MANY.slice(0, 20), (database) => viewResult(database, "samples", withTable(emptyState(), "samples", { page: 2, pageSize: 10 }), []))
    expect([result.page, result.lastPage, result.rows.length]).toEqual([2, 2, 10])
  })

  it("returns the last page for a page after the last page, also for the largest number", async () => {
    const pageOf = (page: number) => withDatabase(CONFIG, MANY, async (database) => {
      const result = await viewResult(database, "samples", withTable(emptyState(), "samples", { page, pageSize: 10, columns: [] }), [])
      if (result.view !== "samples") throw new Error(result.view)
      return { page: result.page, rows: result.rows.map((row) => row.sampleId) }
    })
    expect(await pageOf(4)).toEqual({ page: 3, rows: ["S21", "S22", "S23", "S24", "S25"] })
    expect(await pageOf(Number.MAX_SAFE_INTEGER)).toEqual({ page: 3, rows: ["S21", "S22", "S23", "S24", "S25"] })
  })

  it("has one page without a row if no row matches the conditions", async () => {
    const state: UrlState = { ...withTable(emptyState(), "patients", { page: 5 }), ranges: [{ field: "age", min: 100, max: null }] }
    const result = await withDatabase(CONFIG, MANY, (database) => viewResult(database, "patients", state, []))
    expect([result.page, result.lastPage, result.rows, result.counts.patients]).toEqual([1, 1, [], 0])
  })
})

describe("loadView", () => {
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

  async function load(entries: readonly Record<string, unknown>[] = ENTRIES): Promise<void> {
    writeFileSync(join(dir, "config.json"), JSON.stringify(CONFIG))
    writeFileSync(join(dir, "data.jsonl"), entries.map((entry) => JSON.stringify(entry) + "\n").join(""))
    expect(await loadFiles(join(dir, "config.json"), join(dir, "data.jsonl"), databasePath, () => undefined)).toBe(true)
  }

  it("answers with the config file, the meta fields, the state of the URL, and the result", async () => {
    await load()
    const { httpStatus, data } = await loadView(file, "samples", new URLSearchParams("v.sex=male&s.size=10"), null)
    expect(httpStatus).toBe(200)
    if (data.status !== "ready") throw new Error(data.status)
    expect(data.view).toBe("samples")
    expect(data.config).toEqual(CONFIG)
    expect(data.metaFields).toEqual([{ dataType: "16sSequencing", keys: ["filepath"] }, { dataType: "bloodTest", keys: ["IgE"] }])
    expect(data.state).toEqual({ ...withTable(emptyState(), "samples", { pageSize: 10 }), values: [{ field: "sex", values: ["male"], noValue: false }] })
    expect(data.result?.counts).toEqual({ patients: 1, samples: 2, allPatients: 4, allSamples: 7 })
    expect(data.result?.rows.map((row) => row.patientId)).toEqual(["P2", "P2"])
  })

  it("answers with the status 400 and the problems for a URL with a part that the data do not have", async () => {
    await load()
    expect(await loadView(file, "patients", new URLSearchParams("v.height=1&p.page=0"), null)).toEqual({
      httpStatus: 400,
      data: { status: "invalidUrl", view: "patients", problems: ["The data have no field \"height\".", "\"0\" is not the number of a page."] },
    })
  })

  it("answers with the status 400 for a column of a meta field that the loaded data entries do not have", async () => {
    await load([{ patientId: "P1", sampleId: "S1", dataType: "bloodTest" }])
    const column = new URLSearchParams({ "s.col": "m:[\"bloodTest\",\"IgE\"]" })
    expect((await loadView(file, "samples", column, null)).httpStatus).toBe(400)
    await load()
    expect((await loadView(file, "samples", column, null)).httpStatus).toBe(200)
  })

  it("answers with the status 503 if no load command finished", async () => {
    expect(await loadView(file, "patients", new URLSearchParams(), null)).toEqual({ httpStatus: 503, data: { status: "missing", view: "patients" } })
  })

  it("answers with the status 503 for a database file of another format", async () => {
    await load()
    const instance = await DuckDBInstance.create(databasePath)
    const connection = await instance.connect()
    await connection.run("UPDATE load SET format = 0")
    connection.closeSync()
    instance.closeSync()
    expect(await loadView(file, "samples", new URLSearchParams(), null)).toEqual({ httpStatus: 503, data: { status: "otherFormat", view: "samples" } })
  })

  it("answers without a result for the active condition on the selected patients if the request has no ids", async () => {
    await load()
    const active = new URLSearchParams("selected=1")
    const withoutIds = await loadView(file, "samples", active, null)
    expect(withoutIds.httpStatus).toBe(200)
    expect(withoutIds.data).toMatchObject({ status: "ready", result: null, state: { selectedPatients: true } })

    const withIds = await loadView(file, "samples", active, ["P2"])
    expect(withIds.data).toMatchObject({ status: "ready", result: { counts: { patients: 1, samples: 2 } } })
    const withNoPatient = await loadView(file, "samples", active, [])
    expect(withNoPatient.data).toMatchObject({ status: "ready", result: { counts: { patients: 0, samples: 0 }, rows: [] } })
  })

  it("answers with a result in the Patients view, which does not have the condition on the selected patients", async () => {
    await load()
    const { data } = await loadView(file, "patients", new URLSearchParams("selected=1"), null)
    expect(data).toMatchObject({ status: "ready", result: { counts: { patients: 4 } } })
  })

  it("does not keep a replaced database file open after a request, also after a request with a problem", async () => {
    await load()
    await loadView(file, "patients", new URLSearchParams(), null)
    await loadView(file, "patients", new URLSearchParams("v.height=1"), null)
    await expect(loadView(file, "samples", new URLSearchParams("selected=1"), ["\uD800"])).resolves.toMatchObject({ httpStatus: 200 })
    await load(MANY)
    const { data } = await loadView(file, "patients", new URLSearchParams(), null)
    expect(data).toMatchObject({ status: "ready", result: { counts: { allPatients: 25 } } })
    expect(openFiles(dir)).toEqual([databasePath])
  })
})
