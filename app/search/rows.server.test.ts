import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { exampleConfig } from "../data-files/_config"

import { openTestDatabase, withDatabase, type TestDatabase } from "./_database"
import { ENTRIES, conditions } from "./_example"
import type { Column, Conditions, SortKey } from "./conditions"
import { matchingIds, patientRows, sampleRows, type Page } from "./rows.server"

/** A database of its own for each test, with `ENTRIES`. */
let opened: TestDatabase

beforeEach(async () => {
  opened = await openTestDatabase(exampleConfig(), ENTRIES)
})

afterEach(() => {
  opened.close()
})

function page(changed: Partial<Page> = {}): Page {
  return { columns: [], sort: null, limit: 100, offset: 0, ...changed }
}

const field = (id: string): Column => ({ kind: "field", field: id })
const availability = (dataType: string): Column => ({ kind: "availability", dataType })
const meta = (dataType: string, key: string): Column => ({ kind: "meta", dataType, key })

/** The sample ids of the Samples view in the given order. */
async function sampleOrder(by: SortKey, descending: boolean, changed: Partial<Conditions> = {}): Promise<string[]> {
  return (await sampleRows(opened.database, conditions(changed), page({ sort: { by, descending } }))).map((row) => row.sampleId)
}

/** The patient ids of the Patients view in the given order. */
async function patientOrder(by: SortKey, descending: boolean, changed: Partial<Conditions> = {}): Promise<string[]> {
  return (await patientRows(opened.database, conditions(changed), page({ sort: { by, descending } }))).map((row) => row.patientId)
}

describe("sampleRows", () => {
  it("returns the values of each sample for a column of each kind, in the default order", async () => {
    const columns = [field("patientId"), field("sampleId"), field("dataType"), field("sex"), field("age"), field("samplingDate"), availability("bloodTest"), meta("16sSequencing", "filepath"), meta("bloodTest", "IgE")]
    expect(await sampleRows(opened.database, conditions(), page({ columns }))).toEqual([
      { patientId: "P1", sampleId: "S1", cells: [["P1"], ["S1"], ["bloodTest"], ["female"], [30], ["2019-06-01"], true, [], ["9"]] },
      { patientId: "P1", sampleId: "S2", cells: [["P1"], ["S2"], ["16sSequencing"], ["female"], [31], ["2020-03-01"], false, ["/data/S2.fastq"], []] },
      { patientId: "P2", sampleId: "S3", cells: [["P2"], ["S3"], ["16sSequencing", "bloodTest"], ["male"], [40], ["2021-01-15"], true, ["/data/S3_1.fastq", "/data/S3_2.fastq"], ["10"]] },
      { patientId: "P2", sampleId: "S4", cells: [["P2"], ["S4"], ["metagenomeSequencing"], ["male"], [41], ["2021-02-01"], false, [], []] },
      { patientId: "P3", sampleId: "S5", cells: [["P3"], ["S5"], ["bloodTest"], [], [], [], true, [], []] },
      { patientId: "P4", sampleId: "S6", cells: [["P4"], ["S6"], ["16sSequencing"], ["female"], [30, 35], ["2020-01-01"], false, ["/data/S6.fastq"], []] },
      { patientId: "P4", sampleId: "S7", cells: [["P4"], ["S7"], ["bloodTest"], ["female"], [9], ["2018-05-05"], true, [], ["9"]] },
    ])
  })

  it("returns only the samples that match the conditions", async () => {
    const male = conditions({ values: [{ field: "sex", values: ["male"], noValue: false }] })
    expect(await sampleRows(opened.database, male, page({ columns: [field("age")] }))).toEqual([
      { patientId: "P2", sampleId: "S3", cells: [[40]] },
      { patientId: "P2", sampleId: "S4", cells: [[41]] },
    ])
    expect(await sampleRows(opened.database, conditions({ selectedPatients: ["P3"] }), page())).toEqual([{ patientId: "P3", sampleId: "S5", cells: [] }])
  })

  it("returns a column two times if the request has the column two times", async () => {
    const [row] = await sampleRows(opened.database, conditions(), page({ columns: [field("age"), field("sex"), field("age")], limit: 1 }))
    expect(row).toEqual({ patientId: "P1", sampleId: "S1", cells: [[30], ["female"], [30]] })
  })

  it("has the values of a meta field only for the data type of the column", async () => {
    const rows = await sampleRows(opened.database, conditions(), page({ columns: [meta("bloodTest", "filepath"), meta("16sSequencing", "IgE"), meta("genome", "filepath"), meta("16sSequencing", "\uD800")] }))
    expect(rows.map((row) => row.cells)).toEqual(Array.from({ length: 7 }, () => [[], [], [], []]))
  })

  it("has no data availability for an id that is not a data type of the config file", async () => {
    const rows = await sampleRows(opened.database, conditions(), page({ columns: [availability("genome"), availability("microbiome"), availability("\uD800")] }))
    expect(rows.map((row) => row.cells)).toEqual(Array.from({ length: 7 }, () => [false, false, false]))
  })

  it("sorts in ascending order by the smallest value of a cell, and puts the samples without a value last", async () => {
    // S1 and S6 have the smallest age 30, so the default order decides between the two samples.
    expect(await sampleOrder(field("age"), false)).toEqual(["S7", "S1", "S6", "S2", "S3", "S4", "S5"])
    expect(await sampleOrder(field("samplingDate"), false)).toEqual(["S7", "S1", "S6", "S2", "S3", "S4", "S5"])
  })

  it("sorts in descending order by the largest value of a cell, and puts the samples without a value last", async () => {
    // The largest age of S6 is 35, so S6 is before S2 with the age 31.
    expect(await sampleOrder(field("age"), true)).toEqual(["S4", "S3", "S6", "S2", "S1", "S7", "S5"])
    expect(await sampleOrder(field("samplingDate"), true)).toEqual(["S4", "S3", "S2", "S6", "S1", "S7", "S5"])
  })

  it("keeps the default order for the samples with the same value, in both directions", async () => {
    expect(await sampleOrder(field("sex"), false)).toEqual(["S1", "S2", "S6", "S7", "S3", "S4", "S5"])
    expect(await sampleOrder(field("sex"), true)).toEqual(["S3", "S4", "S1", "S2", "S6", "S7", "S5"])
  })

  it("sorts by the patient id and by the sample id", async () => {
    expect(await sampleOrder(field("patientId"), false)).toEqual(["S1", "S2", "S3", "S4", "S5", "S6", "S7"])
    expect(await sampleOrder(field("patientId"), true)).toEqual(["S6", "S7", "S5", "S3", "S4", "S1", "S2"])
    expect(await sampleOrder(field("sampleId"), true)).toEqual(["S7", "S6", "S5", "S4", "S3", "S2", "S1"])
  })

  it("sorts by the data types of a sample", async () => {
    // S3 has the two data types "16sSequencing" and "bloodTest".
    expect(await sampleOrder(field("dataType"), false)).toEqual(["S2", "S3", "S6", "S1", "S5", "S7", "S4"])
    expect(await sampleOrder(field("dataType"), true)).toEqual(["S4", "S1", "S3", "S5", "S7", "S2", "S6"])
  })

  it("sorts by a data availability column with the samples without the data type first in ascending order", async () => {
    expect(await sampleOrder(availability("bloodTest"), false)).toEqual(["S2", "S4", "S6", "S1", "S3", "S5", "S7"])
    expect(await sampleOrder(availability("bloodTest"), true)).toEqual(["S1", "S3", "S5", "S7", "S2", "S4", "S6"])
    expect(await sampleOrder(availability("genome"), true)).toEqual(["S1", "S2", "S3", "S4", "S5", "S6", "S7"])
  })

  it("sorts by a column of a meta field as text, so 10 is before 9", async () => {
    expect(await sampleOrder(meta("bloodTest", "IgE"), false)).toEqual(["S3", "S1", "S7", "S2", "S4", "S5", "S6"])
    expect(await sampleOrder(meta("bloodTest", "IgE"), true)).toEqual(["S1", "S7", "S3", "S2", "S4", "S5", "S6"])
  })

  it("sorts by a column of a meta field with two values by the smallest value or by the largest value", async () => {
    // S3 has the two values "/data/S3_1.fastq" and "/data/S3_2.fastq".
    expect(await sampleOrder(meta("16sSequencing", "filepath"), false)).toEqual(["S2", "S3", "S6", "S1", "S4", "S5", "S7"])
    expect(await sampleOrder(meta("16sSequencing", "filepath"), true)).toEqual(["S6", "S3", "S2", "S1", "S4", "S5", "S7"])
  })

  it("orders text by the Unicode code points", async () => {
    // In UTF-16, the character U+20BB7 is before the character U+FF21.
    const sexes = ["\u{20BB7}", "\uFF21", "a", "B", "9", "10", "\u3042", ""]
    const entries = sexes.map((sex, index) => ({ patientId: "P1", sampleId: `S${index}`, dataType: "bloodTest", sex, note: sex }))
    await withDatabase(exampleConfig(), entries, async (database) => {
      const order = async (by: SortKey, descending: boolean) => (await sampleRows(database, conditions(), page({ columns: [field("sex")], sort: { by, descending } }))).map((row) => row.cells[0])
      const ascending = [[""], ["10"], ["9"], ["B"], ["a"], ["\u3042"], ["\uFF21"], ["\u{20BB7}"]]
      expect(await order(field("sex"), false)).toEqual(ascending)
      expect(await order(field("sex"), true)).toEqual(ascending.toReversed())
      expect(await order(meta("bloodTest", "note"), false)).toEqual(ascending)
    })
  })

  it("returns the rows of one page, and every sample is on exactly one page", async () => {
    const ids = async (limit: number, offset: number) => (await sampleRows(opened.database, conditions(), page({ limit, offset }))).map((row) => row.sampleId)
    expect(await ids(3, 0)).toEqual(["S1", "S2", "S3"])
    expect(await ids(3, 3)).toEqual(["S4", "S5", "S6"])
    expect(await ids(3, 6)).toEqual(["S7"])
    expect(await ids(3, 7)).toEqual([])
    expect(await ids(0, 0)).toEqual([])
    const sorted = async (limit: number, offset: number) => (await sampleRows(opened.database, conditions(), page({ sort: { by: field("sex"), descending: true }, limit, offset }))).map((row) => row.sampleId)
    expect([...await sorted(2, 0), ...await sorted(2, 2), ...await sorted(2, 4), ...await sorted(2, 6)]).toEqual(["S3", "S4", "S1", "S2", "S6", "S7", "S5"])
  })

  it("has fields, data types, and meta fields with any character in the id", async () => {
    const config = exampleConfig()
    config.filter.fields.push({ id: "it's \"x\"; --", label: "Quote", type: "string" }, { id: "$p0", label: "Placeholder", type: "integer" })
    config.selector.dataType.push({ id: "blood' OR TRUE --", label: "Quote" })
    const entries = [
      { "patientId": "P1", "sampleId": "S1", "dataType": "blood' OR TRUE --", "it's \"x\"; --": "v'1", "$p0": 5, "key' --": "m" },
      { patientId: "P1", sampleId: "S2", dataType: "bloodTest" },
    ]
    await withDatabase(config, entries, async (database) => {
      const columns = [field("it's \"x\"; --"), field("$p0"), availability("blood' OR TRUE --"), meta("blood' OR TRUE --", "key' --")]
      const quoted = conditions({ values: [{ field: "it's \"x\"; --", values: ["v'1"], noValue: false }], ranges: [{ field: "$p0", min: 5, max: 5 }], dataTypes: { ids: ["blood' OR TRUE --"], mode: "sample" } })
      expect(await sampleRows(database, quoted, page({ columns, sort: { by: meta("blood' OR TRUE --", "key' --"), descending: true } }))).toEqual([
        { patientId: "P1", sampleId: "S1", cells: [["v'1"], [5], true, ["m"]] },
      ])
    })
  })

  it.each([
    ["a column of a field that the config file does not have", page({ columns: [field("height")] }), "no field with the id \"height\""],
    ["a sort by a field that the config file does not have", page({ sort: { by: field("height"), descending: false } }), "no field with the id \"height\""],
    ["a sort by the number of matching samples", page({ sort: { by: { kind: "matchingSamples" }, descending: false } }), "Only the Patients view has the number of matching samples"],
    ["a limit below 0", page({ limit: -1 }), "-1 is not an integer from 0"],
    ["an offset that is not an integer", page({ offset: 0.5 }), "0.5 is not an integer from 0"],
  ])("rejects %s", async (_name, request, message) => {
    await expect(sampleRows(opened.database, conditions(), request)).rejects.toThrow(message)
  })

  it("returns an empty cell for a meta field whose name is not valid Unicode text, if the request has no other column of a meta field", async () => {
    const columns = [meta("bloodTest", "\uD800"), meta("\uD800", "IgE")]
    const rows = await sampleRows(opened.database, conditions(), page({ columns }))
    expect(rows.map((row) => row.cells)).toEqual(Array.from({ length: 7 }, () => [[], []]))
  })

  it("returns the values of 400 meta fields for each row", async () => {
    const keys = Array.from({ length: 400 }, (_, index) => `item ${String(index)}`)
    // Each sample has a value for each second meta field, so the page also has cells without a value.
    const entries = ["S1", "S2"].map((sampleId, sample) => ({ patientId: "P1", sampleId, dataType: "bloodTest", ...Object.fromEntries(keys.flatMap((key, index) => (index % 2 === sample ? [[key, `${sampleId} ${key}`]] : []))) }))
    const columns = keys.map((key) => meta("bloodTest", key))
    await withDatabase(exampleConfig(), entries, async (database) => {
      const samples = await sampleRows(database, conditions(), page({ columns }))
      expect(samples.map((row) => row.cells)).toEqual([0, 1].map((sample) => keys.map((key, index) => (index % 2 === sample ? [`S${String(sample + 1)} ${key}`] : []))))
      const patients = await patientRows(database, conditions(), page({ columns }))
      expect(patients.map((row) => row.cells)).toEqual([keys.map((key, index) => [`S${String(index % 2 + 1)} ${key}`])])
    })
  })
})

describe("patientRows", () => {
  it("returns the values of all samples of each patient, each different value one time", async () => {
    const columns = [field("patientId"), field("sampleId"), field("dataType"), field("sex"), field("age"), field("samplingDate"), availability("metagenomeSequencing"), meta("16sSequencing", "filepath"), meta("bloodTest", "IgE")]
    expect(await patientRows(opened.database, conditions(), page({ columns }))).toEqual([
      { patientId: "P1", matchingSamples: 2, samples: 2, cells: [["P1"], ["S1", "S2"], ["16sSequencing", "bloodTest"], ["female"], [30, 31], ["2019-06-01", "2020-03-01"], false, ["/data/S2.fastq"], ["9"]] },
      { patientId: "P2", matchingSamples: 2, samples: 2, cells: [["P2"], ["S3", "S4"], ["16sSequencing", "bloodTest", "metagenomeSequencing"], ["male"], [40, 41], ["2021-01-15", "2021-02-01"], true, ["/data/S3_1.fastq", "/data/S3_2.fastq"], ["10"]] },
      { patientId: "P3", matchingSamples: 1, samples: 1, cells: [["P3"], ["S5"], ["bloodTest"], [], [], [], false, [], []] },
      { patientId: "P4", matchingSamples: 2, samples: 2, cells: [["P4"], ["S6", "S7"], ["16sSequencing", "bloodTest"], ["female"], [9, 30, 35], ["2018-05-05", "2020-01-01"], false, ["/data/S6.fastq"], ["9"]] },
    ])
  })

  it("returns the patients with a matching sample, with the values of the samples that do not match too", async () => {
    // The samples from the age 31 are S2 of P1, S3 and S4 of P2, and S6 of P4.
    const from31 = conditions({ ranges: [{ field: "age", min: 31, max: null }] })
    expect(await patientRows(opened.database, from31, page({ columns: [field("age"), field("sampleId"), availability("bloodTest")] }))).toEqual([
      { patientId: "P1", matchingSamples: 1, samples: 2, cells: [[30, 31], ["S1", "S2"], true] },
      { patientId: "P2", matchingSamples: 2, samples: 2, cells: [[40, 41], ["S3", "S4"], true] },
      { patientId: "P4", matchingSamples: 1, samples: 2, cells: [[9, 30, 35], ["S6", "S7"], true] },
    ])
  })

  it("has each value of a meta field one time if two samples of the patient have the value", async () => {
    const entries = [
      { patientId: "P1", sampleId: "S1", dataType: "bloodTest", IgE: 5 },
      { patientId: "P1", sampleId: "S2", dataType: "bloodTest", IgE: 5 },
      { patientId: "P1", sampleId: "S2", dataType: "bloodTest", IgE: "5" },
      { patientId: "P1", sampleId: "S3", dataType: "bloodTest", IgE: 4.5 },
    ]
    await withDatabase(exampleConfig(), entries, async (database) => {
      expect(await patientRows(database, conditions(), page({ columns: [meta("bloodTest", "IgE")] }))).toEqual([
        { patientId: "P1", matchingSamples: 3, samples: 3, cells: [["4.5", "5"]] },
      ])
    })
  })

  it("does not have the condition on the selected patients", async () => {
    const selected = conditions({ selectedPatients: ["P3"] })
    expect((await patientRows(opened.database, selected, page())).map((row) => row.patientId)).toEqual(["P1", "P2", "P3", "P4"])
  })

  it("sorts by the smallest value of all samples of a patient in ascending order, and by the largest value in descending order", async () => {
    expect(await patientOrder(field("age"), false)).toEqual(["P4", "P1", "P2", "P3"])
    expect(await patientOrder(field("age"), true)).toEqual(["P2", "P4", "P1", "P3"])
    expect(await patientOrder(field("sampleId"), true)).toEqual(["P4", "P3", "P2", "P1"])
    expect(await patientOrder(field("patientId"), true)).toEqual(["P4", "P3", "P2", "P1"])
    expect(await patientOrder(field("sex"), true)).toEqual(["P2", "P1", "P4", "P3"])
  })

  it("sorts by the values of the samples that do not match the conditions too", async () => {
    // Only S6 of P4 matches, and S7 of P4 has the age 9.
    const from31 = { ranges: [{ field: "age", min: 31, max: null }] }
    expect(await patientOrder(field("age"), false, from31)).toEqual(["P4", "P1", "P2"])
  })

  it("sorts by the number of matching samples", async () => {
    const from31 = { ranges: [{ field: "age", min: 31, max: null }] }
    expect(await patientOrder({ kind: "matchingSamples" }, false, from31)).toEqual(["P1", "P4", "P2"])
    expect(await patientOrder({ kind: "matchingSamples" }, true, from31)).toEqual(["P2", "P1", "P4"])
  })

  it("sorts by a data availability column and by a column of a meta field", async () => {
    expect(await patientOrder(availability("metagenomeSequencing"), true)).toEqual(["P2", "P1", "P3", "P4"])
    expect(await patientOrder(meta("bloodTest", "IgE"), false)).toEqual(["P2", "P1", "P4", "P3"])
    expect(await patientOrder(meta("16sSequencing", "filepath"), true)).toEqual(["P4", "P2", "P1", "P3"])
  })

  it("returns the rows of one page", async () => {
    const ids = async (limit: number, offset: number) => (await patientRows(opened.database, conditions(), page({ sort: { by: field("sex"), descending: false }, limit, offset }))).map((row) => row.patientId)
    expect(await ids(3, 0)).toEqual(["P1", "P4", "P2"])
    expect(await ids(3, 3)).toEqual(["P3"])
    expect(await ids(1, 1)).toEqual(["P4"])
  })
})

describe("matchingIds", () => {
  it("returns the ids of all matching samples in the order of the patient id and then the sample id", async () => {
    const entries = [
      { patientId: "P2", sampleId: "S1", dataType: "bloodTest", sex: "male" },
      { patientId: "P1", sampleId: "S9", dataType: "bloodTest", sex: "male" },
      { patientId: "P1", sampleId: "S10", dataType: "bloodTest" },
      { patientId: "P1", sampleId: "S8", dataType: "bloodTest", sex: "male" },
    ]
    await withDatabase(exampleConfig(), entries, async (database) => {
      expect(await matchingIds(database, "samples", conditions())).toEqual(["S10", "S8", "S9", "S1"])
      expect(await matchingIds(database, "samples", conditions({ values: [{ field: "sex", values: ["male"], noValue: false }] }))).toEqual(["S8", "S9", "S1"])
    })
  })

  it("returns each patient with a matching sample one time, in the order of the patient id", async () => {
    expect(await matchingIds(opened.database, "patients", conditions({ values: [{ field: "sex", values: ["female"], noValue: false }] }))).toEqual(["P1", "P4"])
    expect(await matchingIds(opened.database, "patients", conditions({ selectedPatients: [] }))).toEqual(["P1", "P2", "P3", "P4"])
    expect(await matchingIds(opened.database, "patients", conditions({ ranges: [{ field: "age", min: 100, max: null }] }))).toEqual([])
  })
})
