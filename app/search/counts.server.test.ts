import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { exampleConfig } from "../data-files/_config"
import type { Database } from "../database/open.server"

import { openTestDatabase, withDatabase, type TestDatabase } from "./_database"
import { ENTRIES, conditions } from "./_example"
import type { Conditions, DataTypeMode, View } from "./conditions"
import { counts, dataTypeCounts, fieldValues, fieldsWithoutValue, notMatchingCount, samplesOfPatients } from "./counts.server"
import { matchingIds } from "./rows.server"

/** A database of its own for each test, with `ENTRIES`. */
let opened: TestDatabase

beforeEach(async () => {
  opened = await openTestDatabase(exampleConfig(), ENTRIES)
})

afterEach(() => {
  opened.close()
})

function example<T>(run: (database: Database) => Promise<T>): Promise<T> {
  return run(opened.database)
}

/** The ids of the samples that match the conditions in the Samples view. */
function samples(changed: Partial<Conditions>): Promise<string[]> {
  return matchingIds(opened.database, "samples", conditions(changed))
}

const LIMIT = 10
const BLOOD_AND_16S = ["bloodTest", "16sSequencing"]

describe("the conditions", () => {
  it("match every sample if no field has a condition", async () => {
    expect(await samples({})).toEqual(["S1", "S2", "S3", "S4", "S5", "S6", "S7"])
  })

  it("match a sample that has one of the values of a string field", async () => {
    expect(await samples({ values: [{ field: "sex", values: ["female"], noValue: false }] })).toEqual(["S1", "S2", "S6", "S7"])
    expect(await samples({ values: [{ field: "sex", values: ["male", "female"], noValue: false }] })).toEqual(["S1", "S2", "S3", "S4", "S6", "S7"])
  })

  it("match no sample for a value that no sample has, and compare the case of the letters", async () => {
    expect(await samples({ values: [{ field: "sex", values: ["Female"], noValue: false }] })).toEqual([])
  })

  it("match with \"no value\" the samples that have no value of the field", async () => {
    expect(await samples({ values: [{ field: "sex", values: [], noValue: true }] })).toEqual(["S5"])
    expect(await samples({ values: [{ field: "sex", values: ["male"], noValue: true }] })).toEqual(["S3", "S4", "S5"])
  })

  it("ignore a condition of a string field without a value and without \"no value\"", async () => {
    expect(await samples({ values: [{ field: "sex", values: [], noValue: false }] })).toEqual(["S1", "S2", "S3", "S4", "S5", "S6", "S7"])
  })

  it("match a sample with a value in a range, and the range includes the two limits", async () => {
    expect(await samples({ ranges: [{ field: "age", min: 31, max: 40 }] })).toEqual(["S2", "S3", "S6"])
    expect(await samples({ ranges: [{ field: "age", min: 32, max: 39 }] })).toEqual(["S6"])
    expect(await samples({ ranges: [{ field: "samplingDate", min: "2020-01-01", max: "2020-03-01" }] })).toEqual(["S2", "S6"])
    expect(await samples({ ranges: [{ field: "samplingDate", min: "2020-01-02", max: "2020-02-29" }] })).toEqual([])
  })

  it("match a sample with two values of a field if one of the values is in the range", async () => {
    // S6 has the ages 30 and 35.
    expect(await samples({ ranges: [{ field: "age", min: 30, max: 30 }] })).toEqual(["S1", "S6"])
    expect(await samples({ ranges: [{ field: "age", min: 35, max: 35 }] })).toEqual(["S6"])
    expect(await samples({ ranges: [{ field: "age", min: 32, max: 34 }] })).toEqual([])
  })

  it("accept a range with one empty limit", async () => {
    expect(await samples({ ranges: [{ field: "age", min: 40, max: null }] })).toEqual(["S3", "S4"])
    expect(await samples({ ranges: [{ field: "age", min: null, max: 9 }] })).toEqual(["S7"])
    expect(await samples({ ranges: [{ field: "samplingDate", min: null, max: "2019-06-01" }] })).toEqual(["S1", "S7"])
  })

  it("match no sample for a range with a lower limit above the upper limit", async () => {
    expect(await samples({ ranges: [{ field: "age", min: 31, max: 30 }] })).toEqual([])
  })

  it("do not match a sample without a value to a range, and ignore a range with two empty limits", async () => {
    expect(await samples({ ranges: [{ field: "age", min: -1000, max: 1000 }] })).toEqual(["S1", "S2", "S3", "S4", "S6", "S7"])
    expect(await samples({ ranges: [{ field: "age", min: null, max: null }] })).toEqual(["S1", "S2", "S3", "S4", "S5", "S6", "S7"])
  })

  it("match a sample only if the sample matches the condition of every field", async () => {
    expect(await samples({
      values: [{ field: "sex", values: ["female"], noValue: false }],
      ranges: [{ field: "age", min: 30, max: 31 }, { field: "samplingDate", min: "2020-01-01", max: null }],
    })).toEqual(["S2", "S6"])
  })

  it("have conditions on the patient id and on the sample id", async () => {
    expect(await samples({ values: [{ field: "patientId", values: ["P2", "P3", "P9"], noValue: false }] })).toEqual(["S3", "S4", "S5"])
    expect(await samples({ values: [{ field: "sampleId", values: ["S7", "S1"], noValue: false }] })).toEqual(["S1", "S7"])
    // Every sample has a patient id, so "no value" adds no sample.
    expect(await samples({ values: [{ field: "patientId", values: ["P3"], noValue: true }] })).toEqual(["S5"])
    expect(await samples({ values: [{ field: "sampleId", values: [], noValue: true }] })).toEqual([])
  })

  it("do not match a text with half of a surrogate pair to the replacement character that the database would store", async () => {
    const entries = [...ENTRIES, { patientId: "P5", sampleId: "S8", dataType: "bloodTest", sex: "\uFFFD" }, { patientId: "\uFFFD", sampleId: "S9", dataType: "bloodTest" }]
    await withDatabase(exampleConfig(), entries, async (database) => {
      const ids = (sex: string) => matchingIds(database, "samples", conditions({ values: [{ field: "sex", values: [sex], noValue: false }] }))
      expect(await ids("\uFFFD")).toEqual(["S8"])
      expect(await ids("\uD800")).toEqual([])
      expect(await matchingIds(database, "samples", conditions({ selectedPatients: ["\uFFFD"] }))).toEqual(["S9"])
      expect(await matchingIds(database, "samples", conditions({ selectedPatients: ["\uD800", "P3"] }))).toEqual(["S5"])
    })
  })

  it("take a value as a value, and not as a part of the query", async () => {
    const entries = [...ENTRIES, { patientId: "P'5", sampleId: "S8", dataType: "bloodTest", sex: "x' OR TRUE --" }, { patientId: "P6", sampleId: "S9", dataType: "bloodTest", sex: "$p0" }]
    await withDatabase(exampleConfig(), entries, async (database) => {
      const ids = (sex: string) => matchingIds(database, "samples", conditions({ values: [{ field: "sex", values: [sex], noValue: false }] }))
      expect(await ids("x' OR TRUE --")).toEqual(["S8"])
      expect(await ids("' OR TRUE --")).toEqual([])
      expect(await ids("$p0")).toEqual(["S9"])
      expect(await matchingIds(database, "samples", conditions({ selectedPatients: ["P'5"] }))).toEqual(["S8"])
    })
  })

  it.each([
    ["a field that the config file does not have", { values: [{ field: "height", values: ["1"], noValue: false }] }, "no field with the id \"height\""],
    ["values for the field dataType", { values: [{ field: "dataType", values: ["bloodTest"], noValue: false }] }, "does not have a condition with values"],
    ["values for an integer field", { values: [{ field: "age", values: ["30"], noValue: false }] }, "does not have a condition with values"],
    ["a range for a string field", { ranges: [{ field: "sex", min: "a", max: "z" }] }, "does not have a range"],
    ["a text as a limit of an integer field", { ranges: [{ field: "age", min: "30", max: null }] }, "is not an integer"],
    ["a fraction as a limit of an integer field", { ranges: [{ field: "age", min: null, max: 30.5 }] }, "is not an integer"],
    ["a date that the calendar does not have", { ranges: [{ field: "samplingDate", min: "2021-02-29", max: null }] }, "is not a date in the form YYYY-MM-DD"],
    ["a number as a limit of a date field", { ranges: [{ field: "samplingDate", min: null, max: 20200101 }] }, "is not a date in the form YYYY-MM-DD"],
  ] as const)("reject %s", async (_name, changed, message) => {
    await expect(samples(changed)).rejects.toThrow(message)
  })
})

describe("the condition on data types", () => {
  const selected = (mode: DataTypeMode, changed: Partial<Conditions> = {}) => samples({ ...changed, dataTypes: { ids: BLOOD_AND_16S, mode } })

  it("matches, in the mode \"All in one sample\", the samples that have all selected data types", async () => {
    expect(await selected("sample")).toEqual(["S3"])
  })

  it("matches, in the mode \"Any\", the samples that have at least one selected data type", async () => {
    expect(await selected("any")).toEqual(["S1", "S2", "S3", "S5", "S6", "S7"])
  })

  it("matches, in the mode \"All in one patient\", the samples with a selected data type of the patients that have all selected data types in different samples", async () => {
    // P1 and P4 have the two data types in two samples. P3 has only a blood test. S4 of P2 has no selected data type.
    expect(await selected("patient")).toEqual(["S1", "S2", "S3", "S6", "S7"])
  })

  it("applies, in the mode \"All in one patient\", the conditions of the other fields to each sample that has a selected data type", async () => {
    // The blood tests of P1 and P4 are before 2020, so only P2 has the two data types on or after 2020-01-01.
    expect(await selected("patient", { ranges: [{ field: "samplingDate", min: "2020-01-01", max: null }] })).toEqual(["S3"])
    expect(await selected("any", { ranges: [{ field: "samplingDate", min: "2020-01-01", max: null }] })).toEqual(["S2", "S3", "S6"])
  })

  it("gives the same result in the three modes for one selected data type", async () => {
    for (const mode of ["sample", "patient", "any"] as const) {
      expect(await samples({ dataTypes: { ids: ["16sSequencing"], mode } })).toEqual(["S2", "S3", "S6"])
    }
  })

  it("is not a condition without a selected data type", async () => {
    for (const mode of ["sample", "patient", "any"] as const) {
      expect(await samples({ dataTypes: { ids: [], mode } })).toEqual(["S1", "S2", "S3", "S4", "S5", "S6", "S7"])
    }
  })

  it("handles an id that is not a data type of the config file as a data type that no sample has", async () => {
    // "microbiome" is a group of data types.
    for (const unknown of ["genome", "microbiome", "\uD800"]) {
      expect(await samples({ dataTypes: { ids: ["bloodTest", unknown], mode: "sample" } })).toEqual([])
      expect(await samples({ dataTypes: { ids: ["bloodTest", unknown], mode: "patient" } })).toEqual([])
      expect(await samples({ dataTypes: { ids: ["bloodTest", unknown], mode: "any" } })).toEqual(["S1", "S3", "S5", "S7"])
      expect(await samples({ dataTypes: { ids: [unknown], mode: "any" } })).toEqual([])
    }
  })

  it("counts a data type that is selected two times as one data type", async () => {
    expect(await samples({ dataTypes: { ids: ["bloodTest", "bloodTest"], mode: "patient" } })).toEqual(["S1", "S3", "S5", "S7"])
  })
})

describe("counts", () => {
  it("counts the matching patients and samples, and all patients and samples of the database file", async () => {
    await example(async (database) => {
      expect(await counts(database, "samples", conditions())).toEqual({ patients: 4, samples: 7, allPatients: 4, allSamples: 7 })
      const female = conditions({ values: [{ field: "sex", values: ["female"], noValue: false }] })
      expect(await counts(database, "samples", female)).toEqual({ patients: 2, samples: 4, allPatients: 4, allSamples: 7 })
      expect(await counts(database, "samples", conditions({ ranges: [{ field: "age", min: 100, max: null }] }))).toEqual({ patients: 0, samples: 0, allPatients: 4, allSamples: 7 })
    })
  })

  it("gives the same numbers in the two views while the condition on the selected patients is not active", async () => {
    await example(async (database) => {
      const patient = conditions({ dataTypes: { ids: BLOOD_AND_16S, mode: "patient" } })
      expect(await counts(database, "patients", patient)).toEqual({ patients: 3, samples: 5, allPatients: 4, allSamples: 7 })
      expect(await counts(database, "samples", patient)).toEqual({ patients: 3, samples: 5, allPatients: 4, allSamples: 7 })
    })
  })

  it("applies the condition on the selected patients only in the Samples view", async () => {
    await example(async (database) => {
      const selected = conditions({ selectedPatients: ["P1", "P3", "P9"] })
      expect(await counts(database, "samples", selected)).toEqual({ patients: 2, samples: 3, allPatients: 4, allSamples: 7 })
      expect(await counts(database, "patients", selected)).toEqual({ patients: 4, samples: 7, allPatients: 4, allSamples: 7 })
      expect(await matchingIds(database, "samples", selected)).toEqual(["S1", "S2", "S5"])
    })
  })

  it("matches no sample in the Samples view if the condition on the selected patients is active and no patient is selected", async () => {
    await example(async (database) => {
      expect(await counts(database, "samples", conditions({ selectedPatients: [] }))).toEqual({ patients: 0, samples: 0, allPatients: 4, allSamples: 7 })
    })
  })

  it("returns zeros for a database file without a data entry", async () => {
    await withDatabase(exampleConfig(), [], async (database) => {
      expect(await counts(database, "samples", conditions())).toEqual({ patients: 0, samples: 0, allPatients: 0, allSamples: 0 })
      expect(await fieldValues(database, "samples", conditions(), "sex", { contains: "", limit: 10 })).toEqual({ values: [], total: 0, selected: [], noValue: 0 })
      expect(await dataTypeCounts(database, "patients", conditions())).toEqual(new Map([["16sSequencing", 0], ["metagenomeSequencing", 0], ["bloodTest", 0]]))
    })
  })
})

describe("notMatchingCount", () => {
  const female = conditions({ values: [{ field: "sex", values: ["female"], noValue: false }] })
  const count = (view: View, searched: Conditions, ids: readonly string[]): Promise<number> => example((database) => notMatchingCount(database, view, searched, ids))

  it("counts the selected samples that do not match the conditions in the Samples view", async () => {
    expect(await count("samples", female, ["S1", "S3", "S4", "S7"])).toBe(2)
    expect(await count("samples", female, ["S1", "S7"])).toBe(0)
    expect(await count("samples", conditions(), ["S1", "S3"])).toBe(0)
  })

  it("counts the selected patients without a matching sample in the Patients view, and a patient with two matching samples one time", async () => {
    // P1 and P4 have two female samples each.
    expect(await count("patients", female, ["P1", "P2", "P4"])).toBe(1)
    // P4 has a sample with the age 9 and a sample with the ages 30 and 35, so the patient matches.
    expect(await count("patients", conditions({ ranges: [{ field: "age", min: 35, max: 35 }] }), ["P4", "P1", "P2"])).toBe(2)
  })

  it("counts an id that the database file does not have as a row that does not match, also without a condition", async () => {
    expect(await count("samples", conditions(), ["S1", "S99", "\uD800", ""])).toBe(3)
    // A patient id is not the id of a row of the Samples view.
    expect(await count("samples", conditions(), ["P1"])).toBe(1)
  })

  it("counts an id that is in the list two times as one row", async () => {
    expect(await count("samples", female, ["S3", "S3", "S1", "S1"])).toBe(1)
  })

  it("counts no row for no id", async () => {
    expect(await count("samples", female, [])).toBe(0)
  })

  it("uses the condition on the selected patients only in the Samples view", async () => {
    const ofP1 = conditions({ selectedPatients: ["P1"] })
    expect(await count("samples", ofP1, ["S1", "S3"])).toBe(1)
    expect(await count("patients", ofP1, ["P1", "P2"])).toBe(0)
  })
})

describe("samplesOfPatients", () => {
  it("counts every sample of the patients, and no sample for a patient that the database file does not have", async () => {
    expect(await samplesOfPatients(opened.database, ["P1", "P3"])).toBe(3)
    expect(await samplesOfPatients(opened.database, ["P3", "P3", "P99"])).toBe(1)
    expect(await samplesOfPatients(opened.database, [])).toBe(0)
  })
})

describe("fieldValues", () => {
  it("counts the samples in the Samples view, and the patients in the Patients view", async () => {
    await example(async (database) => {
      expect(await fieldValues(database, "samples", conditions(), "sex", { contains: "", limit: LIMIT })).toEqual({
        values: [{ value: "female", count: 4 }, { value: "male", count: 2 }],
        total: 2,
        selected: [],
        noValue: 1,
      })
      expect(await fieldValues(database, "patients", conditions(), "sex", { contains: "", limit: LIMIT })).toEqual({
        values: [{ value: "female", count: 2 }, { value: "male", count: 1 }],
        total: 2,
        selected: [],
        noValue: 1,
      })
    })
  })

  it("does not use the condition of the field itself, and uses the conditions of the other fields", async () => {
    await example(async (database) => {
      const female = { field: "sex", values: ["female"], noValue: false }
      expect(await fieldValues(database, "samples", conditions({ values: [female] }), "sex", { contains: "", limit: LIMIT })).toEqual({
        values: [{ value: "female", count: 4 }, { value: "male", count: 2 }],
        total: 2,
        selected: [{ value: "female", count: 4 }],
        noValue: 1,
      })
      // The samples from the age 31 are S2, S3, S4, and S6.
      const from31 = conditions({ values: [female], ranges: [{ field: "age", min: 31, max: null }] })
      expect(await fieldValues(database, "samples", from31, "sex", { contains: "", limit: LIMIT })).toEqual({
        values: [{ value: "female", count: 2 }, { value: "male", count: 2 }],
        total: 2,
        selected: [{ value: "female", count: 2 }],
        noValue: 0,
      })
      expect((await fieldValues(database, "patients", from31, "sex", { contains: "", limit: LIMIT })).values).toEqual([{ value: "female", count: 2 }, { value: "male", count: 1 }])
    })
  })

  it("counts, in the mode \"All in one patient\", the rows that match if the value is the only value of the condition", async () => {
    await example(async (database) => {
      const patient = conditions({ dataTypes: { ids: BLOOD_AND_16S, mode: "patient" } })
      // With "female", P1 and P4 have the two data types. With "male", S3 of P2 has the two data types. P3 has no 16S sequencing.
      expect(await fieldValues(database, "samples", patient, "sex", { contains: "", limit: LIMIT })).toEqual({
        values: [{ value: "female", count: 4 }, { value: "male", count: 1 }],
        total: 2,
        selected: [],
        noValue: 0,
      })
      expect(await fieldValues(database, "patients", patient, "sex", { contains: "", limit: LIMIT })).toEqual({
        values: [{ value: "female", count: 2 }, { value: "male", count: 1 }],
        total: 2,
        selected: [],
        noValue: 0,
      })
      // With the patient P4 only, the blood test of P4 is S7 and the 16S sequencing of P4 is S6.
      expect((await fieldValues(database, "samples", patient, "patientId", { contains: "", limit: LIMIT })).values).toEqual([
        { value: "P1", count: 2 },
        { value: "P2", count: 1 },
        { value: "P3", count: 0 },
        { value: "P4", count: 2 },
      ])
      // One sample alone has the two data types only if the sample is S3.
      expect((await fieldValues(database, "samples", patient, "sampleId", { contains: "", limit: 3 })).values).toEqual([
        { value: "S1", count: 0 },
        { value: "S2", count: 0 },
        { value: "S3", count: 1 },
      ])
    })
  })

  it("lists the values that the field has in the database file, also the values with the count 0", async () => {
    await example(async (database) => {
      const old = conditions({ ranges: [{ field: "age", min: 40, max: null }] })
      expect((await fieldValues(database, "samples", old, "sex", { contains: "", limit: LIMIT })).values).toEqual([{ value: "female", count: 0 }, { value: "male", count: 2 }])
    })
  })

  it("lists the values in ascending order up to the limit, and returns the number of all values", async () => {
    await example(async (database) => {
      const first = await fieldValues(database, "samples", conditions(), "sampleId", { contains: "", limit: 3 })
      expect(first.values).toEqual([{ value: "S1", count: 1 }, { value: "S2", count: 1 }, { value: "S3", count: 1 }])
      expect(first.total).toBe(7)
      expect(await fieldValues(database, "patients", conditions(), "patientId", { contains: "", limit: 0 })).toEqual({ values: [], total: 4, selected: [], noValue: 0 })
    })
  })

  it("lists the first values in ascending order, and not the first values in the order of the samples", async () => {
    // The database file has the samples in the order of the patient id: S10, S8, and S9 of P1, and then S1 of P2.
    const entries = [
      { patientId: "P2", sampleId: "S1", dataType: "bloodTest" },
      { patientId: "P1", sampleId: "S9", dataType: "bloodTest" },
      { patientId: "P1", sampleId: "S10", dataType: "bloodTest" },
      { patientId: "P1", sampleId: "S8", dataType: "bloodTest" },
    ]
    await withDatabase(exampleConfig(), entries, async (database) => {
      const { values, total } = await fieldValues(database, "samples", conditions(), "sampleId", { contains: "", limit: 2 })
      expect(values).toEqual([{ value: "S1", count: 1 }, { value: "S10", count: 1 }])
      expect(total).toBe(4)
    })
  })

  it("lists the values that contain the text, and ignores the case of the ASCII letters", async () => {
    const entries = [
      { patientId: "P1", sampleId: "R101-a", dataType: "bloodTest", sex: "Ab\u00C9" },
      { patientId: "P1", sampleId: "r101-B", dataType: "bloodTest", sex: "aB\u00E9" },
      { patientId: "P2", sampleId: "R205", dataType: "bloodTest", sex: "100%_x" },
    ]
    await withDatabase(exampleConfig(), entries, async (database) => {
      const found = async (fieldId: string, contains: string) => {
        const { values, total } = await fieldValues(database, "samples", conditions(), fieldId, { contains, limit: 10 })
        expect(total).toBe(values.length)
        return values.map(({ value }) => value)
      }
      expect(await found("sampleId", "r101")).toEqual(["R101-a", "r101-B"])
      expect(await found("sampleId", "01-B")).toEqual(["r101-B"])
      expect(await found("sampleId", "5")).toEqual(["R205"])
      expect(await found("sampleId", "R2050")).toEqual([])
      // The letter with an accent is not an ASCII letter.
      expect(await found("sex", "B\u00E9")).toEqual(["aB\u00E9"])
      expect(await found("sex", "ab")).toEqual(["Ab\u00C9", "aB\u00E9"])
      // The characters % and _ are not patterns.
      expect(await found("sex", "%")).toEqual(["100%_x"])
      expect(await found("sex", "_")).toEqual(["100%_x"])
      expect(await found("sex", "a%")).toEqual([])
      // A text with half of a surrogate pair is in no value.
      expect(await found("sex", "\uD800")).toEqual([])
    })
  })

  it("returns the count of each value of the condition of the field, also of a value that the database file does not have", async () => {
    await example(async (database) => {
      const selected = conditions({ values: [{ field: "sampleId", values: ["S7", "S99", "S1", "\uD800"], noValue: false }] })
      const result = await fieldValues(database, "samples", selected, "sampleId", { contains: "6", limit: 10 })
      expect(result).toEqual({
        values: [{ value: "S6", count: 1 }],
        total: 1,
        selected: [{ value: "S7", count: 1 }, { value: "S99", count: 0 }, { value: "S1", count: 1 }, { value: "\uD800", count: 0 }],
        noValue: 0,
      })
    })
  })

  it("handles the empty text as a value, and not as \"no value\"", async () => {
    const entries = [
      { patientId: "P1", sampleId: "S1", dataType: "bloodTest", sex: "" },
      { patientId: "P1", sampleId: "S2", dataType: "bloodTest", sex: "" },
      { patientId: "P2", sampleId: "S3", dataType: "bloodTest" },
    ]
    await withDatabase(exampleConfig(), entries, async (database) => {
      expect(await fieldValues(database, "samples", conditions(), "sex", { contains: "", limit: 10 })).toEqual({ values: [{ value: "", count: 2 }], total: 1, selected: [], noValue: 1 })
      expect(await matchingIds(database, "samples", conditions({ values: [{ field: "sex", values: [""], noValue: false }] }))).toEqual(["S1", "S2"])
      expect(await matchingIds(database, "samples", conditions({ values: [{ field: "sex", values: [], noValue: true }] }))).toEqual(["S3"])
    })
  })

  it("orders the values by the Unicode code points", async () => {
    // In UTF-16, the character U+20BB7 is before the character U+FF21.
    const sexes = ["\u{20BB7}", "\uFF21", "a", "B", "9", "10", "\u3042"]
    const entries = sexes.map((sex, index) => ({ patientId: "P1", sampleId: `S${index}`, dataType: "bloodTest", sex }))
    await withDatabase(exampleConfig(), entries, async (database) => {
      const { values } = await fieldValues(database, "samples", conditions(), "sex", { contains: "", limit: 10 })
      expect(values.map(({ value }) => value)).toEqual(["10", "9", "B", "a", "\u3042", "\uFF21", "\u{20BB7}"])
    })
  })

  it("applies the condition on the selected patients only in the Samples view", async () => {
    await example(async (database) => {
      const selected = conditions({ selectedPatients: ["P1"] })
      expect((await fieldValues(database, "samples", selected, "sex", { contains: "", limit: 10 })).values).toEqual([{ value: "female", count: 2 }, { value: "male", count: 0 }])
      expect((await fieldValues(database, "patients", selected, "sex", { contains: "", limit: 10 })).values).toEqual([{ value: "female", count: 2 }, { value: "male", count: 1 }])
    })
  })

  it.each([
    ["the field dataType", "dataType", "does not have a list of values"],
    ["an integer field", "age", "does not have a list of values"],
    ["a field that the config file does not have", "height", "no field with the id \"height\""],
  ])("rejects %s", async (_name, fieldId, message) => {
    await expect(example((database) => fieldValues(database, "samples", conditions(), fieldId, { contains: "", limit: 10 }))).rejects.toThrow(message)
  })

  it("rejects a limit that is not an integer from 0", async () => {
    for (const limit of [-1, 1.5, Number.NaN]) {
      await expect(example((database) => fieldValues(database, "samples", conditions(), "sex", { contains: "", limit }))).rejects.toThrow("is not an integer from 0")
    }
  })
})

describe("fieldsWithoutValue", () => {
  it("returns the string fields that have a sample without a value, and never the patient id, the sample id, the data type, or a field of another type", async () => {
    // S5 has no sex, no age, and no sampling date.
    await example(async (database) => {
      expect(await fieldsWithoutValue(database)).toEqual(["sex"])
    })
  })

  it("does not return a field that has, in every sample, a value in one of the data entries, also if the value is the empty text", async () => {
    const config = exampleConfig()
    config.filter.fields.push({ id: "research", label: "Research", type: "string" }, { id: "note", label: "Note", type: "string" })
    const entries = [
      { patientId: "P1", sampleId: "S1", dataType: "bloodTest", sex: "female", research: "", note: "a" },
      // The second data entry of S2 has the sex of S2.
      { patientId: "P1", sampleId: "S2", dataType: "bloodTest", sex: null, research: "R" },
      { patientId: "P1", sampleId: "S2", dataType: "16sSequencing", sex: "female", research: "R", note: null },
    ]
    await withDatabase(config, entries, async (database) => {
      expect(await fieldsWithoutValue(database)).toEqual(["note"])
    })
  })

  it("returns no field for a database file without a data entry, and for a config file with only the required fields", async () => {
    await withDatabase(exampleConfig(), [], async (database) => {
      expect(await fieldsWithoutValue(database)).toEqual([])
    })
    const config = exampleConfig()
    config.filter.fields = config.filter.fields.filter((field) => ["patientId", "sampleId", "dataType"].includes(field.id))
    await withDatabase(config, [{ patientId: "P1", sampleId: "S1", dataType: "bloodTest" }], async (database) => {
      expect(await fieldsWithoutValue(database)).toEqual([])
    })
  })
})

describe("dataTypeCounts", () => {
  const counted = (view: "patients" | "samples", changed: Partial<Conditions>) => example(async (database) => Object.fromEntries(await dataTypeCounts(database, view, conditions(changed))))

  it("counts, without a selected data type, the rows that have each data type", async () => {
    expect(await counted("samples", {})).toEqual({ "16sSequencing": 3, "metagenomeSequencing": 1, "bloodTest": 4 })
    expect(await counted("patients", {})).toEqual({ "16sSequencing": 3, "metagenomeSequencing": 1, "bloodTest": 4 })
  })

  it("returns the data types in the order of the config file", async () => {
    await example(async (database) => {
      expect([...(await dataTypeCounts(database, "samples", conditions())).keys()]).toEqual(["16sSequencing", "metagenomeSequencing", "bloodTest"])
    })
  })

  it("counts, in the mode \"Any\", without the condition on data types", async () => {
    expect(await counted("samples", { dataTypes: { ids: ["bloodTest"], mode: "any" } })).toEqual({ "16sSequencing": 3, "metagenomeSequencing": 1, "bloodTest": 4 })
  })

  it("counts, in the mode \"All in one sample\", the matching rows that have the data type", async () => {
    // The samples with a blood test are S1, S3, S5, and S7. Only S3 has also the 16S sequencing.
    expect(await counted("samples", { dataTypes: { ids: ["bloodTest"], mode: "sample" } })).toEqual({ "16sSequencing": 1, "metagenomeSequencing": 0, "bloodTest": 4 })
    expect(await counted("patients", { dataTypes: { ids: ["bloodTest"], mode: "sample" } })).toEqual({ "16sSequencing": 1, "metagenomeSequencing": 0, "bloodTest": 4 })
  })

  it("counts, in the mode \"All in one patient\", the matching rows that have the data type", async () => {
    // The matching samples are S1, S2, S3, S6, and S7.
    expect(await counted("samples", { dataTypes: { ids: BLOOD_AND_16S, mode: "patient" } })).toEqual({ "16sSequencing": 3, "metagenomeSequencing": 0, "bloodTest": 3 })
    expect(await counted("patients", { dataTypes: { ids: BLOOD_AND_16S, mode: "patient" } })).toEqual({ "16sSequencing": 3, "metagenomeSequencing": 0, "bloodTest": 3 })
  })

  it("uses the conditions of the other fields in every mode", async () => {
    const male = { values: [{ field: "sex", values: ["male"], noValue: false }] }
    for (const mode of ["sample", "patient", "any"] as const) {
      expect(await counted("samples", { ...male, dataTypes: { ids: [], mode } })).toEqual({ "16sSequencing": 1, "metagenomeSequencing": 1, "bloodTest": 1 })
      expect(await counted("patients", { ...male, dataTypes: { ids: [], mode } })).toEqual({ "16sSequencing": 1, "metagenomeSequencing": 1, "bloodTest": 1 })
    }
  })

  it("counts the samples in the Samples view, and the patients of these samples in the Patients view", async () => {
    // P1 has a blood test in two samples.
    const entries = [
      { patientId: "P1", sampleId: "S1", dataType: "bloodTest" },
      { patientId: "P1", sampleId: "S2", dataType: "bloodTest" },
      { patientId: "P1", sampleId: "S2", dataType: "16sSequencing" },
      { patientId: "P2", sampleId: "S3", dataType: "bloodTest" },
    ]
    await withDatabase(exampleConfig(), entries, async (database) => {
      for (const mode of ["sample", "patient", "any"] as const) {
        const selected = conditions({ dataTypes: { ids: ["bloodTest"], mode } })
        expect(Object.fromEntries(await dataTypeCounts(database, "samples", selected))).toEqual({ "16sSequencing": 1, "metagenomeSequencing": 0, "bloodTest": 3 })
        expect(Object.fromEntries(await dataTypeCounts(database, "patients", selected))).toEqual({ "16sSequencing": 1, "metagenomeSequencing": 0, "bloodTest": 2 })
      }
    })
  })
})
