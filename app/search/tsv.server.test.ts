import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import * as fc from "fast-check"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { exampleConfig } from "../data-files/_config"
import { openFiles } from "../database/_database"
import { loadFiles } from "../database/load.server"
import { databaseFile, type Database } from "../database/open.server"

import { openTestDatabase, withDatabase, type TestDatabase } from "./_database"
import { ENTRIES, conditions } from "./_example"
import { expectedTsv, modelSamples } from "./_model"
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
    const texts = ["", "a, b", "\"quoted\"", "1+1=2", " space ", "\u3042\u{20BB7}", "\u2028\u0085\u000B", "\\t", "\u0000x\u0000"]
    const entries = texts.map((sex, index) => ({ patientId: "P1", sampleId: `S${index}`, dataType: "bloodTest", sex, note: sex }))
    await withDatabase(exampleConfig(), entries, async (database) => {
      const cells = texts.map((text) => (text === "\"quoted\"" ? "\"\"\"quoted\"\"\"" : text))
      expect(await rowsOf(database, { columns: [field("sex"), meta("bloodTest", "note")] })).toEqual(cells.map((cell) => [cell, cell]))
      // The values are in the order of the code points, and the empty text is the first value.
      expect(await rowsOf(database, { view: "patients", columns: [field("sex")] })).toEqual([["\", \u0000x\u0000,  space , \"\"quoted\"\", 1+1=2, \\t, a, b, \u2028\u0085\u000B, \u3042\u{20BB7}\""]])
    })
  })

  it("quotes a cell that has a quotation mark, so that a program that reads quotation marks reads the same rows, columns, and values", async () => {
    const texts = ["\"open quote", "ok", "end\"", "\"5 mg\" twice", "5\" tube", "\""]
    const entries = texts.map((sex, index) => ({ "patientId": "P1", "sampleId": `S${index}`, "dataType": "bloodTest", sex, "age": index, "a\"b": sex }))
    await withDatabase(exampleConfig(), entries, async (database) => {
      const columns = [field("sampleId"), field("sex"), field("age"), meta("bloodTest", "a\"b")]
      expect(await textOf(database, { columns })).toBe(
        "\uFEFFsampleId\tsex\tage\t\"bloodTest: a\"\"b\"\n"
        + "S0\t\"\"\"open quote\"\t0\t\"\"\"open quote\"\n"
        + "S1\tok\t1\tok\n"
        + "S2\t\"end\"\"\"\t2\t\"end\"\"\"\n"
        + "S3\t\"\"\"5 mg\"\" twice\"\t3\t\"\"\"5 mg\"\" twice\"\n"
        + "S4\t\"5\"\" tube\"\t4\t\"5\"\" tube\"\n"
        + "S5\t\"\"\"\"\t5\t\"\"\"\"\n",
      )
    })
  })

  it("puts ' before a cell that starts with =, +, -, or @, also with a full-width character or after spaces, and is not a number", async () => {
    const starts = ["=1+2", "+a", "-a", "@SUM(1,2)", "\uFF1D1", "\uFF0B1", "\uFF0D1", "\uFF20a", "=", "+", "-", "@"]
    const spaces = [" =1", "  -a", "\u00A0=1", "\u3000\uFF1D1", "\u000B=1", "\u000C+a", "\u2028@a", "\uFEFF=1"]
    // Each of these texts is not one number, and is not numbers joined with ", ".
    const almostNumbers = ["--1", "+-1", "-1+2", "+1+2", "-1.", "-.", "-e1", "-1e", "-1.5e-", "- 1", "-1 ", " -1", "-\uFF11", "+Infinity", "-0x1", "-1,2", "-1,000", "-1, ", "-1, a", "-1, -2, =3"]
    const texts = [...starts, ...spaces, ...almostNumbers]
    const entries = texts.map((sex, index) => ({ patientId: "P1", sampleId: `S${index}`, dataType: "bloodTest", age: index, sex, note: sex }))
    await withDatabase(exampleConfig(), entries, async (database) => {
      // A cell with a comma has no quotation mark, so the cell is not in quotation marks.
      expect(await rowsOf(database, { columns: [field("sex"), meta("bloodTest", "note")], sort: { by: field("age"), descending: false } }))
        .toEqual(texts.map((text) => [`'${text}`, `'${text}`]))
    })
  })

  it("puts ' before a cell that starts with = after the tab character, line feed, or carriage return became a space", async () => {
    const texts = ["\t=1", "\n+a", "\r\n@a", "\t\uFF0Da", "\t-1"]
    const entries = texts.map((sex, index) => ({ patientId: "P1", sampleId: `S${index}`, dataType: "bloodTest", sex }))
    await withDatabase(exampleConfig(), entries, async (database) => {
      expect((await rowsOf(database, { columns: [field("sex")] })).flat()).toEqual(["' =1", "' +a", "'  @a", "' \uFF0Da", "' -1"])
    })
  })

  it("puts ' before a cell that starts with =, +, -, or @ after the character U+0000, because a spreadsheet program does not read the character", async () => {
    const texts = ["\u0000=1+1", "\u0000\u0000+a", " \u0000 @a", "\u0000\uFF1D1"]
    const entries = texts.map((sex, index) => ({ patientId: "P1", sampleId: `S${index}`, dataType: "bloodTest", sex, note: sex }))
    await withDatabase(exampleConfig(), entries, async (database) => {
      expect(await textOf(database, { columns: [field("sex"), meta("bloodTest", "note"), availability("\u0000=a")] }))
        .toBe(`\uFEFFsex\tbloodTest: note\t'\u0000=a\n${texts.map((text) => `'${text}\t'${text}\tfalse\n`).join("")}`)
    })
  })

  it("does not change a number, an empty cell, or a text that has =, +, -, or @ only after the start", async () => {
    const texts = ["-1", "+1.5", "-1.5e-3", ".5", "-.5", "+.5E+10", "-0", "1e5", "", " ", "a=1", "1-2", "a, =b", "'=1", "\u0085=1", "x@example.org"]
    const entries = texts.map((sex, index) => ({ patientId: "P1", sampleId: `S${index}`, dataType: "bloodTest", age: index, sex, note: sex }))
    // A meta field with a number in the data entry has the text that JavaScript writes for the number.
    const numbers = [-1, -1.5e-7, -9007199254740991]
    const numberEntries = numbers.map((value, index) => ({ patientId: "P1", sampleId: `T${index}`, dataType: "bloodTest", age: texts.length + index, value }))
    await withDatabase(exampleConfig(), [...entries, ...numberEntries], async (database) => {
      const rows = await rowsOf(database, { columns: [field("sex"), meta("bloodTest", "note"), meta("bloodTest", "value")], sort: { by: field("age"), descending: false } })
      expect(rows).toEqual([...texts.map((text) => [text, text, ""]), ["", "", "-1"], ["", "", "-1.5e-7"], ["", "", "-9007199254740991"]])
    })
  })

  it("does not change a cell with more than one number, and puts ' before a cell whose first value starts with a sign and that has a value that is not a number", async () => {
    const valuesBySample = [["-1", "-2"], ["+1.5", "-.5e2"], ["-1", "a"], ["=b", "a"], ["1", "=a"]]
    const entries = valuesBySample.flatMap((values, index) => values.map((value, place) => ({
      patientId: `P${index}`,
      sampleId: `S${index}`,
      dataType: "bloodTest",
      sex: value,
      note: value,
      age: -place - 1,
    })))
    await withDatabase(exampleConfig(), entries, async (database) => {
      const cells = ["-1, -2", "+1.5, -.5e2", "'-1, a", "'=b, a", "1, =a"]
      for (const view of ["samples", "patients"] as const) {
        expect(await rowsOf(database, { view, columns: [field("sex"), meta("bloodTest", "note"), field("age")] }))
          .toEqual(cells.map((cell) => [cell, cell, "-2, -1"]))
      }
    })
  })

  it("puts ' before a name in the first line that starts with =, +, -, or @, and then puts a name with a quotation mark in quotation marks", async () => {
    const config = exampleConfig()
    config.filter.fields.push({ id: "=note", label: "Note", type: "string" })
    const entries = [{ "patientId": "P1", "sampleId": "S1", "dataType": "bloodTest", "=note": "=HYPERLINK(\"u\",\"x\")" }]
    await withDatabase(config, entries, async (database) => {
      const columns = [field("=note"), availability("-1"), availability("-1, +2"), availability("\t@a"), availability("\uFF0B\"b"), meta("=t", "k"), meta("bloodTest", "=k")]
      expect(await textOf(database, { columns })).toBe(
        "\uFEFF'=note\t-1\t-1, +2\t' @a\t\"'\uFF0B\"\"b\"\t'=t: k\tbloodTest: =k\n"
        + "\"'=HYPERLINK(\"\"u\"\",\"\"x\"\")\"\tfalse\tfalse\tfalse\tfalse\t\t\n",
      )
    })
  })

  it("writes the names and the cells that the rules of the export give for every text", async () => {
    const unit = fc.constantFrom("=", "+", "-", "@", "\uFF1D", "\uFF0B", "\uFF0D", "\uFF20", "\"", "'", " ", "\u00A0", "\u3000", "\u000B", "\u0085", "\u0000", "\t", "\n", "\r", ", ", ".", "e", "0", "1", "a")
    const text = fc.string({ unit, maxLength: 6 })
    const entry = fc.record({ sample: fc.nat(5), value: text })
    await fc.assert(fc.property(fc.array(entry, { minLength: 1, maxLength: 20 }), fc.array(text, { maxLength: 5 }), async (values, names) => {
      const config = exampleConfig()
      const entries = values.map(({ sample, value }) => ({ patientId: `P${sample % 2}`, sampleId: `S${sample}`, dataType: "bloodTest", sex: value, note: value }))
      const columns = [field("sex"), meta("bloodTest", "note"), ...names.map(availability)]
      const samples = modelSamples(config, entries)
      await withDatabase(config, entries, async (database) => {
        for (const view of ["samples", "patients"] as const) {
          expect(await textOf(database, { view, columns })).toBe(expectedTsv(config, samples, view, conditions(), null, columns, null))
        }
      })
    }), { numRuns: 50 })
  }, 120_000)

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

  it("writes an empty cell for a meta field whose name is not valid Unicode text, if the request has no other column of a meta field", async () => {
    expect(await rowsOf(opened.database, { conditions: conditions({ selectedPatients: ["P3"] }), columns: [meta("bloodTest", "\uD800"), meta("\uD800", "IgE")] }))
      .toEqual([["", ""]])
  })

  it("has the values of 400 meta fields in each line", async () => {
    const keys = Array.from({ length: 400 }, (_, index) => `item ${String(index)}`)
    // Each sample has a value for each second meta field, so a line also has cells without a value.
    const entries = ["S1", "S2"].map((sampleId, sample) => ({ patientId: "P1", sampleId, dataType: "bloodTest", ...Object.fromEntries(keys.flatMap((key, index) => (index % 2 === sample ? [[key, `${sampleId} ${key}`]] : []))) }))
    const columns = keys.map((key) => meta("bloodTest", key))
    await withDatabase(exampleConfig(), entries, async (database) => {
      expect(await rowsOf(database, { columns })).toEqual([0, 1].map((sample) => keys.map((key, index) => (index % 2 === sample ? `S${String(sample + 1)} ${key}` : ""))))
    })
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
