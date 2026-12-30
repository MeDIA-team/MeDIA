import { execFile } from "node:child_process"
import { promisify } from "node:util"

import * as fc from "fast-check"
import { describe, expect, it } from "vitest"

import { fakeStorage } from "../_storage"
import { storedTexts } from "../browser-storage"
import { text } from "../data-files/_arbitraries"

import { TSV_FIELD, fileTime, formBodyOf, onTsvProblem, readTsvBody, reportTsvProblem, storedTsvBody, tsvFileName, type TsvBody } from "./tsv-request"

const TIME = "2026-12-30T093005"

/** The request that a browser sends for a form with the fields. */
function formRequest(fields: Record<string, string>): Request {
  return new Request("http://localhost/tsv/samples", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  })
}

/** The result of the function while the clock of the process has the time zone of Tokyo, which is 9 hours after Coordinated Universal Time. */
function inTokyo<T>(run: () => T): T {
  const before = process.env.TZ
  process.env.TZ = "Asia/Tokyo"
  try {
    return run()
  } finally {
    if (before === undefined) delete process.env.TZ
    else process.env.TZ = before
  }
}

describe("fileTime", () => {
  it("has the date and the time of the clock of the browser, with two digits for each part after the year", () => {
    // The constructor reads its numbers as a time of the time zone of the process, and the month from 0.
    expect(fileTime(new Date(2026, 11, 30, 9, 30, 5))).toBe("2026-12-30T093005")
    expect(fileTime(new Date(2027, 0, 2, 0, 0, 0))).toBe("2027-01-02T000000")
    expect(fileTime(new Date(1999, 9, 10, 23, 59, 59, 999))).toBe("1999-10-10T235959")
  })

  it("has the time of the time zone of the clock, and not Coordinated Universal Time", () => {
    // 03:04:05 on the next day in the time zone.
    expect(inTokyo(() => fileTime(new Date("2026-01-02T18:04:05Z")))).toBe("2026-01-03T030405")
  })

  it("is a text that readTsvBody reads as the time, for any time of the years with four digits", async () => {
    const times = fc.date({ min: new Date(1000, 0, 1), max: new Date(9999, 11, 31), noInvalidDate: true })
    await fc.assert(fc.property(times, (date) => {
      expect(readTsvBody({ time: fileTime(date) })?.time).toBe(fileTime(date))
    }))
  })
})

describe("tsvFileName", () => {
  it("has the view and the time for an export of all matching rows", () => {
    expect(tsvFileName("patients", "matching", TIME)).toBe("MeDIA_patients_2026-12-30T093005.tsv")
    expect(tsvFileName("samples", "matching", TIME)).toBe("MeDIA_samples_2026-12-30T093005.tsv")
  })

  it("also has \"selected\" for an export of the selected rows, so that a person tells the two files apart", () => {
    expect(tsvFileName("patients", "selected", TIME)).toBe("MeDIA_patients_selected_2026-12-30T093005.tsv")
    expect(tsvFileName("samples", "selected", TIME)).toBe("MeDIA_samples_selected_2026-12-30T093005.tsv")
  })
})

describe("readTsvBody", () => {
  it("reads the columns, the selected patients, the selected rows, and the time", () => {
    const body = { columns: ["f:sex", "a:bloodTest"], selectedPatients: ["P2", "P1"], rows: ["S3", "", "S1"], time: TIME }
    expect(readTsvBody(body)).toEqual(body)
  })

  it("reads no selected rows from a body without rows, which is an export of all matching rows", () => {
    expect(readTsvBody({ columns: null, selectedPatients: [], rows: null, time: TIME })).toEqual({ columns: null, selectedPatients: [], rows: null, time: TIME })
    expect(readTsvBody({ time: TIME })).toEqual({ columns: null, selectedPatients: [], rows: null, time: TIME })
  })

  it("reads an export of no row from selected rows without an id, which is not an export of all matching rows", () => {
    expect(readTsvBody({ rows: [], time: TIME })?.rows).toEqual([])
  })

  it.each([
    [null],
    [undefined],
    [`{"time":"${TIME}"}`],
    [[]],
    [{}],
    [{ columns: null, selectedPatients: [], rows: null }],
    [{ time: null }],
    [{ time: 20261230093005 }],
    [{ time: "" }],
    [{ time: "2026-12-30T09:30:05" }],
    [{ time: "2026-12-30T0930050" }],
    [{ time: "2026-12-30 093005" }],
    [{ time: " 2026-12-30T093005" }],
    [{ time: "2026-12-30T093005\n" }],
    [{ time: "2026-12-30T093005\"; filename=\"a.html" }],
    [{ time: "２０２６-12-30T093005" }],
    [{ time: TIME, rows: "S1" }],
    [{ time: TIME, rows: [1] }],
    [{ time: TIME, rows: ["S1", null] }],
    [{ time: TIME, rows: { 0: "S1" } }],
    [{ time: TIME, rows: false }],
    [{ time: TIME, columns: "f:sex" }],
    [{ time: TIME, selectedPatients: [1] }],
  ])("reads no body from the value %j, which the app does not send", (value) => {
    expect(readTsvBody(value)).toBeNull()
  })
})

describe("formBodyOf", () => {
  it("is the value of the JSON in the field of the form", async () => {
    expect(await formBodyOf(formRequest({ [TSV_FIELD]: "{\"rows\":[\"S1\"],\"time\":\"t\"}" }))).toEqual({ rows: ["S1"], time: "t" })
    expect(await formBodyOf(formRequest({ [TSV_FIELD]: "null" }))).toBeNull()
  })

  it("is undefined for a form without the field, and for a field that is not JSON", async () => {
    expect(await formBodyOf(formRequest({}))).toBeUndefined()
    expect(await formBodyOf(formRequest({ other: "{}" }))).toBeUndefined()
    expect(await formBodyOf(formRequest({ [TSV_FIELD]: "" }))).toBeUndefined()
    expect(await formBodyOf(formRequest({ [TSV_FIELD]: "{\"rows\":" }))).toBeUndefined()
  })

  it("is undefined for a request that is not a form", async () => {
    const json = new Request("http://localhost/tsv/samples", { method: "POST", headers: { "Content-Type": "application/json" }, body: `{"${TSV_FIELD}":"{}"}` })
    expect(await formBodyOf(json)).toBeUndefined()
    expect(await formBodyOf(new Request("http://localhost/tsv/samples", { method: "POST" }))).toBeUndefined()
  })

  it("stops the read of a body that is larger than each body that the app sends, and refuses the body with the status 413", async () => {
    const chunk = new Uint8Array(2 ** 20).fill(0x20)
    let sent = 0
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent === 200) {
          controller.close()
          return
        }
        sent++
        controller.enqueue(chunk)
      },
    })
    const headers = { "Content-Type": "application/x-www-form-urlencoded" }
    const large = new Request("http://localhost/tsv/samples", { method: "POST", headers, body, duplex: "half" } as RequestInit)
    await expect(formBodyOf(large)).rejects.toMatchObject({ status: 413 })
    // The unit is MiB. The stream can have a few chunks in its queue.
    expect(sent).toBeLessThan(70)
  })

  /** The request with the body as it is, with the type of a form. */
  const rawRequest = (body: string): Request => new Request("http://localhost/tsv/samples", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body })

  // The process of the test has a large heap, so the body is read in a process with a small heap.
  it("is undefined for a body of 16 MiB with 8 million fields, in a process with a heap of 128 MB", async () => {
    const script = `
      import { formBodyOf } from ${JSON.stringify(new URL("./tsv-request.ts", import.meta.url).href)}
      const body = "a&".repeat(8 * 2 ** 20)
      const request = new Request("http://localhost/tsv/samples", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body })
      console.log(String(await formBodyOf(request)))
    `
    const args = ["--max-old-space-size=128", "--import", import.meta.resolve("tsx"), "--input-type=module", "--eval", script]
    const { stdout } = await promisify(execFile)(process.execPath, args, { timeout: 50_000 })
    expect(stdout).toBe("undefined\n")
  }, 60_000)

  it.each([
    ["two fields", `${TSV_FIELD}=1&other=2`],
    ["the field two times", `${TSV_FIELD}=1&${TSV_FIELD}=2`],
    ["a separator after the field", `${TSV_FIELD}=1&`],
    ["a separator before the field", `&${TSV_FIELD}=1`],
    ["a field with another name", "other=1"],
    ["a field with a longer name", `${TSV_FIELD}x=1`],
    ["the name without a value", TSV_FIELD],
  ])("is undefined for a body with %s", async (_name, body) => {
    expect(await formBodyOf(rawRequest(body))).toBeUndefined()
  })

  it("reads + as a space, and %XX as a byte of UTF-8", async () => {
    expect(await formBodyOf(rawRequest(`${TSV_FIELD}=%22a+b%2Bc%26d%3De+%E6%82%A3%e8%80%85%22`))).toBe("a b+c&d=e 患者")
  })

  it.each([
    ["a % without two digits", "%2"],
    ["a % with letters that are not digits", "%zz"],
    ["bytes that are not UTF-8", "%E6%82"],
  ])("is undefined for a value with %s", async (_name, escape) => {
    expect(await formBodyOf(rawRequest(`${TSV_FIELD}=%22${escape}%22`))).toBeUndefined()
  })

  it("reads the body that a form sends for readTsvBody, for an id and a column with any character", async () => {
    const texts = fc.array(text(), { maxLength: 6 })
    const bodies = fc.record({ columns: fc.option(texts, { nil: null }), selectedPatients: texts, rows: fc.option(texts, { nil: null }), time: fc.constant(TIME) })
    await fc.assert(fc.property(bodies, async (body: TsvBody) => {
      expect(readTsvBody(await formBodyOf(formRequest({ [TSV_FIELD]: JSON.stringify(body) })))).toEqual(body)
    }))
  })

  it("reads an id with a character that a form changes outside of JSON: a line feed, a carriage return, and half of a surrogate pair", async () => {
    const rows = ["a\nb", "a\r\nb", "a\rb", "\uD800", "a+b c%20&d=e", "患者 1"]
    expect(await formBodyOf(formRequest({ [TSV_FIELD]: JSON.stringify({ rows }) }))).toEqual({ rows })
  })
})

describe("storedTsvBody", () => {
  const NOW = new Date(2026, 11, 30, 9, 30, 5)
  const TEXTS = {
    "media.columns.patients": "[\"f:age\"]",
    "media.columns.samples": "[\"f:sex\",\"a:bloodTest\"]",
    "media.selected.patients": "[\"P2\",\"P1\"]",
    "media.selected.samples": "[\"S3\",\"S1\"]",
  }
  const stored = (texts: Record<string, string> = TEXTS) => storedTexts(() => fakeStorage(texts), null)

  it("has the columns of the view, no selected rows for an export of all matching rows, and the time of the request", () => {
    expect(storedTsvBody("patients", "matching", false, NOW, stored())).toEqual({ columns: ["f:age"], selectedPatients: [], rows: null, time: TIME })
    expect(storedTsvBody("samples", "matching", false, NOW, stored())).toEqual({ columns: ["f:sex", "a:bloodTest"], selectedPatients: [], rows: null, time: TIME })
  })

  it("has the selected rows of the view for an export of the selected rows, in the order of the storage", () => {
    expect(storedTsvBody("patients", "selected", false, NOW, stored()).rows).toEqual(["P2", "P1"])
    expect(storedTsvBody("samples", "selected", false, NOW, stored()).rows).toEqual(["S3", "S1"])
  })

  it("has the selected patients only for the Samples view with the active condition on the selected patients", () => {
    expect(storedTsvBody("samples", "matching", true, NOW, stored()).selectedPatients).toEqual(["P2", "P1"])
    expect(storedTsvBody("samples", "selected", true, NOW, stored())).toMatchObject({ selectedPatients: ["P2", "P1"], rows: ["S3", "S1"] })
    expect(storedTsvBody("samples", "matching", false, NOW, stored()).selectedPatients).toEqual([])
    // The Patients view does not have the condition, and its selected rows are the rows of an export.
    expect(storedTsvBody("patients", "selected", true, NOW, stored())).toMatchObject({ selectedPatients: [], rows: ["P2", "P1"] })
  })

  it("has no columns and no id for a storage without a text, and selected rows without an id for an export of the selected rows", () => {
    expect(storedTsvBody("samples", "matching", true, NOW, stored({}))).toEqual({ columns: null, selectedPatients: [], rows: null, time: TIME })
    expect(storedTsvBody("samples", "selected", true, NOW, stored({}))).toEqual({ columns: null, selectedPatients: [], rows: [], time: TIME })
  })

  it("has the time of the clock of the browser, and not Coordinated Universal Time", () => {
    expect(inTokyo(() => storedTsvBody("samples", "matching", false, new Date("2026-01-02T18:04:05Z"), stored())).time).toBe("2026-01-03T030405")
  })

  it("is a body that readTsvBody reads", () => {
    const body = storedTsvBody("samples", "selected", true, NOW, stored())
    expect(readTsvBody(JSON.parse(JSON.stringify(body)))).toEqual(body)
  })

  it("uses the storage of the browser, which has no text on a server", () => {
    expect(storedTsvBody("samples", "selected", true, NOW)).toEqual({ columns: null, selectedPatients: [], rows: [], time: TIME })
  })
})

describe("onTsvProblem", () => {
  it("calls every listener for each problem, until the listener stops", () => {
    const calls: string[] = []
    const stopFirst = onTsvProblem(() => calls.push("first"))
    const stopSecond = onTsvProblem(() => calls.push("second"))
    reportTsvProblem("samples", "matching")
    expect(calls).toEqual(["first", "second"])
    stopFirst()
    reportTsvProblem("samples", "matching")
    expect(calls).toEqual(["first", "second", "second"])
    stopSecond()
    reportTsvProblem("samples", "matching")
    expect(calls).toHaveLength(3)
  })

  it("gives the listener the view and the rows of the export button of the request", () => {
    const calls: [string, string][] = []
    const stop = onTsvProblem((view, rows) => calls.push([view, rows]))
    reportTsvProblem("patients", "selected")
    reportTsvProblem("samples", "matching")
    stop()
    expect(calls).toEqual([["patients", "selected"], ["samples", "matching"]])
  })
})
