import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { exampleConfig } from "../data-files/_config"
import { openFiles } from "../database/_database"
import { loadFiles } from "../database/load.server"
import { databaseFile, type Database } from "../database/open.server"

import { openTestDatabase, withDatabase, type TestDatabase } from "./_database"
import { ENTRIES, conditions } from "./_example"
import { joined } from "./_text"
import type { Column } from "./conditions"
import { tsv, type TsvRequest } from "./tsv.server"

/** A database of its own for each test, with `ENTRIES`. */
let opened: TestDatabase

beforeEach(async () => {
  opened = await openTestDatabase(exampleConfig(), ENTRIES)
})

afterEach(() => {
  opened.close()
})

const field = (id: string): Column => ({ kind: "field", field: id })
const availability = (dataType: string): Column => ({ kind: "availability", dataType })
const meta = (dataType: string, key: string): Column => ({ kind: "meta", dataType, key })

/** The export of all samples in the default order without a column, changed in the given parts. */
function request(changed: Partial<TsvRequest> = {}): TsvRequest {
  return { view: "samples", conditions: conditions(), selected: null, columns: [], sort: null, ...changed }
}

/** The text of the export. */
function textOf(database: Database, changed: Partial<TsvRequest>): Promise<string> {
  return joined(tsv(database, request(changed)))
}

/**
 * The cells of the lines after the first line. The function checks that the text starts
 * with the byte order mark and that every line ends with a line feed.
 */
async function rowsOf(database: Database, changed: Partial<TsvRequest>): Promise<string[][]> {
  const text = await textOf(database, changed)
  expect(text.startsWith("\uFEFF")).toBe(true)
  expect(text.endsWith("\n")).toBe(true)
  return text.slice(1, -1).split("\n").slice(1).map((line) => line.split("\t"))
}

/** 5000 samples of 50 patients. A result with 5000 rows has more than one part. */
function manyEntries(): Record<string, unknown>[] {
  return Array.from({ length: 5000 }, (_, index) => ({
    patientId: `P${String(index % 50).padStart(2, "0")}`,
    sampleId: `S${String(index).padStart(4, "0")}`,
    dataType: "bloodTest",
    age: index,
  }))
}

describe("tsv", () => {
  it("writes the ids of the columns in the first line, and one line for each sample in the default order", async () => {
    const columns = [field("patientId"), field("sampleId"), field("dataType"), field("sex"), field("age"), field("samplingDate"), availability("bloodTest"), meta("16sSequencing", "filepath"), meta("bloodTest", "IgE")]
    expect(await textOf(opened.database, { columns })).toBe(
      "\uFEFFpatientId\tsampleId\tdataType\tsex\tage\tsamplingDate\tbloodTest\t16sSequencing: filepath\tbloodTest: IgE\n"
      + "P1\tS1\tbloodTest\tfemale\t30\t2019-06-01\ttrue\t\t9\n"
      + "P1\tS2\t16sSequencing\tfemale\t31\t2020-03-01\tfalse\t/data/S2.fastq\t\n"
      + "P2\tS3\t16sSequencing, bloodTest\tmale\t40\t2021-01-15\ttrue\t/data/S3_1.fastq, /data/S3_2.fastq\t10\n"
      + "P2\tS4\tmetagenomeSequencing\tmale\t41\t2021-02-01\tfalse\t\t\n"
      + "P3\tS5\tbloodTest\t\t\t\ttrue\t\t\n"
      + "P4\tS6\t16sSequencing\tfemale\t30, 35\t2020-01-01\tfalse\t/data/S6.fastq\t\n"
      + "P4\tS7\tbloodTest\tfemale\t9\t2018-05-05\ttrue\t\t9\n",
    )
  })

  it("writes one line for each patient, with each different value of all samples of the patient one time in ascending order", async () => {
    const columns = [field("patientId"), field("sampleId"), field("dataType"), field("sex"), field("age"), field("samplingDate"), availability("metagenomeSequencing"), meta("16sSequencing", "filepath"), meta("bloodTest", "IgE")]
    expect(await textOf(opened.database, { view: "patients", columns })).toBe(
      "\uFEFFpatientId\tsampleId\tdataType\tsex\tage\tsamplingDate\tmetagenomeSequencing\t16sSequencing: filepath\tbloodTest: IgE\n"
      + "P1\tS1, S2\t16sSequencing, bloodTest\tfemale\t30, 31\t2019-06-01, 2020-03-01\tfalse\t/data/S2.fastq\t9\n"
      + "P2\tS3, S4\t16sSequencing, bloodTest, metagenomeSequencing\tmale\t40, 41\t2021-01-15, 2021-02-01\ttrue\t/data/S3_1.fastq, /data/S3_2.fastq\t10\n"
      + "P3\tS5\tbloodTest\t\t\t\tfalse\t\t\n"
      // The ages are in the order of the numbers. The order of the texts is 30, 35, 9.
      + "P4\tS6, S7\t16sSequencing, bloodTest\tfemale\t9, 30, 35\t2018-05-05, 2020-01-01\tfalse\t/data/S6.fastq\t9\n",
    )
  })

  it("writes only the first line if no row matches the conditions", async () => {
    const none = conditions({ ranges: [{ field: "age", min: 100, max: null }] })
    expect(await textOf(opened.database, { conditions: none, columns: [field("sampleId"), field("age")] })).toBe("\uFEFFsampleId\tage\n")
    expect(await textOf(opened.database, { view: "patients", conditions: none, columns: [field("patientId")] })).toBe("\uFEFFpatientId\n")
  })

  it("writes an empty line for each row if the request has no column", async () => {
    expect(await textOf(opened.database, { view: "patients" })).toBe("\uFEFF\n\n\n\n\n")
  })

  it("writes a column two times if the request has the column two times", async () => {
    expect(await textOf(opened.database, { conditions: conditions({ selectedPatients: ["P3"] }), columns: [field("sampleId"), availability("bloodTest"), field("sampleId")] }))
      .toBe("\uFEFFsampleId\tbloodTest\tsampleId\nS5\ttrue\tS5\n")
  })

  it("writes all rows and not the rows of one page, in the sort order", async () => {
    const entries = manyEntries()
    await withDatabase(exampleConfig(), entries, async (database) => {
      const parts: string[] = []
      for await (const part of tsv(database, request({ columns: [field("sampleId"), field("patientId")], sort: { by: field("age"), descending: true } }))) parts.push(part)
      expect(parts.length).toBeGreaterThan(1)
      expect(parts.join("")).toBe("\uFEFFsampleId\tpatientId\n" + entries.toReversed().map((entry) => `${String(entry.sampleId)}\t${String(entry.patientId)}\n`).join(""))
      // Each part ends at the end of a line.
      expect(parts.every((part) => part.endsWith("\n"))).toBe(true)
    })
  })

  it("replaces each tab character, line feed, and carriage return in a value and in the first line with one space", async () => {
    const config = exampleConfig()
    config.filter.fields.push({ id: "no\tte\n", label: "Note", type: "string" })
    config.selector.dataType.push({ id: "skin\r\nImage", label: "Skin image" })
    const entries = [
      { "patientId": "P\t1", "sampleId": "S\n1", "dataType": "skin\r\nImage", "sex": "a\tb\nc\r\nd", "no\tte\n": "\t", "file\tpath": "x\ny" },
      { "patientId": "P\t1", "sampleId": "S\n1", "dataType": "skin\r\nImage", "sex": "\n", "file\tpath": "x\ty" },
    ]
    await withDatabase(config, entries, async (database) => {
      const columns = [field("patientId"), field("sampleId"), field("dataType"), field("sex"), field("no\tte\n"), availability("skin\r\nImage"), meta("skin\r\nImage", "file\tpath")]
      for (const view of ["samples", "patients"] as const) {
        expect(await textOf(database, { view, columns })).toBe(
          "\uFEFFpatientId\tsampleId\tdataType\tsex\tno te \tskin  Image\tskin  Image: file path\n"
          // The two values of the sex are a line feed, and a text with the four characters.
          + "P 1\tS 1\tskin  Image\t , a b c  d\t \ttrue\tx y, x y\n",
        )
      }
    })
  })

  it("keeps every other character of a value, and writes a value that is the empty text as the empty text", async () => {
    const texts = ["", "a, b", "\"quoted\"", "=1+1", " space ", "\u3042\u{20BB7}", "\u2028\u0085\u000B", "\\t", "\u0000x\u0000"]
    const entries = texts.map((sex, index) => ({ patientId: "P1", sampleId: `S${index}`, dataType: "bloodTest", sex, note: sex }))
    await withDatabase(exampleConfig(), entries, async (database) => {
      expect(await rowsOf(database, { columns: [field("sex"), meta("bloodTest", "note")] })).toEqual(texts.map((text) => [text, text]))
      // The values are in the order of the code points, and the empty text is the first value.
      expect(await rowsOf(database, { view: "patients", columns: [field("sex")] })).toEqual([[", \u0000x\u0000,  space , \"quoted\", =1+1, \\t, a, b, \u2028\u0085\u000B, \u3042\u{20BB7}"]])
    })
  })

  it("writes an integer with all digits and a date in the form YYYY-MM-DD", async () => {
    const entries = [
      { patientId: "P1", sampleId: "S1", dataType: "bloodTest", age: -9007199254740991, samplingDate: "0001-01-01" },
      { patientId: "P1", sampleId: "S1", dataType: "bloodTest", age: 9007199254740991, samplingDate: "9999-12-31" },
      { patientId: "P1", sampleId: "S1", dataType: "bloodTest", age: 0, samplingDate: "2024-02-29" },
    ]
    await withDatabase(exampleConfig(), entries, async (database) => {
      expect(await rowsOf(database, { columns: [field("age"), field("samplingDate")] })).toEqual([["-9007199254740991, 0, 9007199254740991", "0001-01-01, 2024-02-29, 9999-12-31"]])
    })
  })

  it("writes false in a data availability column for an id that is not a data type of the config file", async () => {
    expect(await textOf(opened.database, { conditions: conditions({ selectedPatients: ["P3"] }), columns: [availability("genome"), availability("microbiome"), meta("genome", "filepath")] }))
      .toBe("\uFEFFgenome\tmicrobiome\tgenome: filepath\nfalse\tfalse\t\n")
  })
})

describe("tsv of the selected rows", () => {
  it("writes every selected sample, also a selected sample that does not match the conditions, and no other sample", async () => {
    const male = conditions({ values: [{ field: "sex", values: ["male"], noValue: false }] })
    expect(await rowsOf(opened.database, { conditions: male, selected: ["S5", "S3", "S1"], columns: [field("sampleId"), field("sex")] }))
      .toEqual([["S1", "female"], ["S3", "male"], ["S5", ""]])
  })

  it("writes every selected patient, also a selected patient without a matching sample, with the values of all samples of the patient", async () => {
    const male = conditions({ values: [{ field: "sex", values: ["male"], noValue: false }] })
    expect(await rowsOf(opened.database, { view: "patients", conditions: male, selected: ["P4", "P2"], columns: [field("patientId"), field("sampleId"), field("age"), availability("bloodTest"), meta("bloodTest", "IgE")] }))
      .toEqual([["P2", "S3, S4", "40, 41", "true", "10"], ["P4", "S6, S7", "9, 30, 35", "true", "9"]])
  })

  it("writes a row one time if the request has the id two times, and writes no row for an id that no row has", async () => {
    expect((await rowsOf(opened.database, { selected: ["S2", "S9", "S2", "", "P1"], columns: [field("sampleId")] })).flat()).toEqual(["S2"])
    expect((await rowsOf(opened.database, { view: "patients", selected: ["P3", "P9", "P3", "", "S1"], columns: [field("patientId")] })).flat()).toEqual(["P3"])
  })

  it("does not match an id with half of a surrogate pair to the replacement character that the database would store", async () => {
    const entries = [...ENTRIES, { patientId: "\uFFFD", sampleId: "\uFFFD", dataType: "bloodTest" }]
    await withDatabase(exampleConfig(), entries, async (database) => {
      expect((await rowsOf(database, { selected: ["\uFFFD"], columns: [field("sampleId")] })).flat()).toEqual(["\uFFFD"])
      expect((await rowsOf(database, { selected: ["\uD800", "S1"], columns: [field("sampleId")] })).flat()).toEqual(["S1"])
      expect((await rowsOf(database, { view: "patients", selected: ["\uFFFD"], columns: [field("patientId")] })).flat()).toEqual(["\uFFFD"])
      expect((await rowsOf(database, { view: "patients", selected: ["\uD800", "P1"], columns: [field("patientId")] })).flat()).toEqual(["P1"])
    })
  })

  it("writes only the first line if no row is selected", async () => {
    expect(await textOf(opened.database, { selected: [], columns: [field("sampleId")] })).toBe("\uFEFFsampleId\n")
    expect(await textOf(opened.database, { view: "patients", selected: [], columns: [field("patientId")] })).toBe("\uFEFFpatientId\n")
  })

  it("writes the selected rows in the sort order, with the rows without a value last", async () => {
    const selected = ["S5", "S7", "S6", "S2"]
    expect((await rowsOf(opened.database, { selected, columns: [field("sampleId")], sort: { by: field("age"), descending: false } })).flat()).toEqual(["S7", "S6", "S2", "S5"])
    expect((await rowsOf(opened.database, { selected, columns: [field("sampleId")], sort: { by: field("age"), descending: true } })).flat()).toEqual(["S6", "S2", "S7", "S5"])
    expect((await rowsOf(opened.database, { view: "patients", selected: ["P3", "P1", "P4"], columns: [field("patientId")], sort: { by: field("age"), descending: false } })).flat()).toEqual(["P4", "P1", "P3"])
  })

  it("sorts the selected patients by the number of matching samples, and a patient without a matching sample has the number 0", async () => {
    // The samples from the age 31 are S2 of P1, S3 and S4 of P2, and S6 of P4. P3 has no matching sample.
    const from31 = conditions({ ranges: [{ field: "age", min: 31, max: null }] })
    const patients = async (descending: boolean) => (await rowsOf(opened.database, { view: "patients", conditions: from31, selected: ["P1", "P2", "P3", "P4"], columns: [field("patientId")], sort: { by: { kind: "matchingSamples" }, descending } })).flat()
    expect(await patients(false)).toEqual(["P3", "P1", "P4", "P2"])
    expect(await patients(true)).toEqual(["P2", "P1", "P4", "P3"])
  })

  it("does not use the condition on the selected patients for the selected samples", async () => {
    expect((await rowsOf(opened.database, { conditions: conditions({ selectedPatients: ["P1"] }), selected: ["S5"], columns: [field("sampleId")] })).flat()).toEqual(["S5"])
  })

  it("writes all selected rows and not the rows of one page", async () => {
    const entries = manyEntries()
    await withDatabase(exampleConfig(), entries, async (database) => {
      // Every second sample, in another order than the order of the export.
      const selected = entries.filter((_, index) => index % 2 === 1).map((entry) => String(entry.sampleId)).toReversed()
      const rows = await rowsOf(database, { selected, columns: [field("sampleId")], sort: { by: field("age"), descending: false } })
      expect(rows.flat()).toEqual(selected.toReversed())
    })
  })
})

describe("tsv, for a request that the config file does not allow", () => {
  it.each([
    ["a column of a field that the config file does not have", { columns: [field("height")] }, "no field with the id \"height\""],
    ["a sort by a field that the config file does not have", { sort: { by: field("height"), descending: false } }, "no field with the id \"height\""],
    ["a sort by the number of matching samples in the Samples view", { sort: { by: { kind: "matchingSamples" }, descending: false } }, "Only the Patients view has the number of matching samples"],
    ["a condition on a field that the config file does not have", { conditions: conditions({ values: [{ field: "height", values: ["1"], noValue: false }] }) }, "no field with the id \"height\""],
  ] as const)("throws for %s, before the function returns the first part", (_name, changed, message) => {
    expect(() => tsv(opened.database, request(changed))).toThrow(message)
  })
})

describe("tsv, if the caller stops before the last part", () => {
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "media-tsv-"))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it("closes the result, so the database file closes when the request calls release", async () => {
    writeFileSync(join(dir, "config.json"), JSON.stringify(exampleConfig()))
    writeFileSync(join(dir, "data.jsonl"), manyEntries().map((entry) => JSON.stringify(entry) + "\n").join(""))
    expect(await loadFiles(join(dir, "config.json"), join(dir, "data.jsonl"), join(dir, "media.duckdb"), () => undefined)).toBe(true)
    const file = databaseFile(join(dir, "media.duckdb"))
    const reader = await file.open()
    if (reader.status !== "ready") throw new Error(`The status of the database file is ${reader.status}.`)
    // After this call, the file closes when the request calls release.
    file.close()

    const parts = tsv(reader.database, request({ columns: [field("sampleId")] }))
    const first = await parts.next()
    expect(first.value?.startsWith("\uFEFFsampleId\nS0000\n")).toBe(true)
    expect(first.value?.split("\n").length).toBeLessThan(5000)
    await parts.return()
    reader.release()
    expect(openFiles(dir)).toEqual([])
  })
})
