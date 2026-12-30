import { describe, expect, it } from "vitest"

import { exampleConfig } from "./_config"
import { checked, chunksOf, cut } from "./_entry-file"
import { checkEntryFile } from "./entry-file"

const config = exampleConfig()
const check = (content: string | readonly Uint8Array[]) => checked(content, config)
const line = (entry: Record<string, unknown>) => JSON.stringify({ patientId: "P1", sampleId: "S1", dataType: "bloodTest", ...entry })
const bytes = (text: string) => new TextEncoder().encode(text)

describe("checkEntryFile", () => {
  it("returns no error and counts the lines, the samples, and the patients", async () => {
    const file = [line({}), line({ dataType: "16sSequencing" }), line({ sampleId: "S2" }), line({ patientId: "P2", sampleId: "S3" })].join("\n") + "\n"
    expect(await check(file)).toEqual({ errors: [], summary: { lines: 4, errors: 0, samples: 3, patients: 2 } })
  })

  it("reads the last line if the file does not end with a newline character", async () => {
    expect(await check(`${line({})}\n${line({ sampleId: "S2" })}`)).toEqual({ errors: [], summary: { lines: 2, errors: 0, samples: 2, patients: 1 } })
  })

  it("returns no error for a file with no line", async () => {
    expect(await check("")).toEqual({ errors: [], summary: { lines: 0, errors: 0, samples: 0, patients: 0 } })
    expect(await check([])).toEqual({ errors: [], summary: { lines: 0, errors: 0, samples: 0, patients: 0 } })
  })

  it("accepts lines that end with a carriage return and a newline character", async () => {
    expect((await check(`${line({})}\r\n${line({ sampleId: "S2" })}\r\n`)).errors).toEqual([])
  })

  it("reports an empty line with the number of the line, and keeps the numbers of the next lines", async () => {
    const file = `${line({})}\n\n${line({ age: "x" })}\n \t\r\n\n`
    expect((await check(file)).errors).toEqual([
      { line: 2, reason: "The line is empty." },
      { line: 3, reason: "\"age\" is not an integer from -9007199254740991 to 9007199254740991." },
      { line: 4, reason: "The line is empty." },
      { line: 5, reason: "The line is empty." },
    ])
  })

  it("reports a line that is not JSON, and a line that is JSON and not an object", async () => {
    const file = `{"patientId": "P1", \n[${line({})}]\n${line({})} ${line({})}\n${line({})}\n`
    expect(await check(file)).toEqual({
      errors: [
        { line: 1, reason: "The line is not valid JSON." },
        { line: 2, reason: "The line is not a JSON object." },
        { line: 3, reason: "The line is not valid JSON." },
      ],
      summary: { lines: 4, errors: 3, samples: 1, patients: 1 },
    })
  })

  it("reports a line that is not valid UTF-8, and checks the lines after the line", async () => {
    // "日本" in Shift_JIS.
    const shiftJis = new Uint8Array([0x93, 0xfa, 0x96, 0x7b])
    const second = new Uint8Array([...bytes(`{"patientId": "P1", "sampleId": "S1", "dataType": "bloodTest", "note": "`), ...shiftJis, ...bytes(`"}\n`)])
    const file = [bytes(`${line({})}\n`), second, bytes(`${line({ age: 1.5 })}\n`)]
    expect((await check(file)).errors).toEqual([
      { line: 2, reason: "The line is not valid UTF-8." },
      { line: 3, reason: "\"age\" is not an integer from -9007199254740991 to 9007199254740991." },
    ])
  })

  it("reports a byte order mark at the start of the file", async () => {
    expect((await check(`\uFEFF${line({})}\n${line({})}\n`)).errors).toEqual([
      { line: 1, reason: "The file starts with a byte order mark (BOM). Remove the byte order mark." },
    ])
    expect((await check(`${line({})}\n\uFEFF${line({})}\n`)).errors).toEqual([
      { line: 2, reason: "The line is not valid JSON." },
    ])
  })

  it("reads a character whose bytes are in two chunks", async () => {
    const file = bytes(`${line({ 備考: "再検査" })}\n${line({ sampleId: "検体2" })}\n`)
    for (let place = 1; place < file.length; place += 1) {
      expect(await check(cut(file, [place]))).toEqual({ errors: [], summary: { lines: 2, errors: 0, samples: 2, patients: 1 } })
    }
  })

  it("reports a sample whose entries have different patientId values, with the line of the first entry of the sample", async () => {
    const file = [
      line({ patientId: "P1", sampleId: "S1" }),
      line({ patientId: "P2", sampleId: "S2" }),
      line({ patientId: "P2", sampleId: "S1" }),
      line({ patientId: "P1", sampleId: "S1" }),
      line({ patientId: "P3", sampleId: "S1", age: "x" }),
    ].join("\n")
    expect(await check(file)).toEqual({
      errors: [
        { line: 3, reason: "The sample \"S1\" has the patientId \"P2\", but line 1 has the patientId \"P1\" for the same sample." },
        { line: 5, reason: "\"age\" is not an integer from -9007199254740991 to 9007199254740991." },
        { line: 5, reason: "The sample \"S1\" has the patientId \"P3\", but line 1 has the patientId \"P1\" for the same sample." },
      ],
      summary: { lines: 5, errors: 3, samples: 2, patients: 3 },
    })
  })

  it("returns no error if the entries of one sample have different values of a field", async () => {
    const file = [line({ sex: "female", age: 34 }), line({ sex: "male", age: 35, dataType: "16sSequencing" }), line({})].join("\n")
    expect(await check(file)).toEqual({ errors: [], summary: { lines: 3, errors: 0, samples: 1, patients: 1 } })
  })

  it("does not count a sample or a patient from a line without a valid patientId and sampleId", async () => {
    const file = [line({ patientId: "" }), line({ sampleId: null }), line({ patientId: 1, sampleId: "S9" }), line({ patientId: "P9", sampleId: "" })].join("\n")
    expect((await check(file)).summary).toEqual({ lines: 4, errors: 4, samples: 0, patients: 0 })
  })

  it("gives each line without an error to the function that receives the entries, and waits for the function", async () => {
    const file = [line({ age: 1 }), line({ age: "x" }), "", line({ sampleId: "S2", patientId: "P2" }), line({ sampleId: "S2", patientId: "P3" })].join("\n")
    const received: string[] = []
    const summary = await checkEntryFile(chunksOf([bytes(file)]), config, () => undefined, async (entry, number) => {
      received.push(`start ${number}`)
      // The wait is longer than the time to read the next line.
      await new Promise((resolve) => setTimeout(resolve, 5))
      received.push(`end ${number} ${String(entry.sampleId)} ${String(entry.age)}`)
    })
    expect(received).toEqual(["start 1", "end 1 S1 1", "start 4", "end 4 S2 undefined"])
    expect(summary).toEqual({ lines: 5, errors: 3, samples: 2, patients: 3 })
  })

  it("handles a sampleId with the name of a property of every object", async () => {
    const file = [line({ sampleId: "__proto__" }), line({ sampleId: "constructor" }), line({ sampleId: "__proto__", patientId: "P2" })].join("\n")
    expect(await check(file)).toEqual({
      errors: [{ line: 3, reason: "The sample \"__proto__\" has the patientId \"P2\", but line 1 has the patientId \"P1\" for the same sample." }],
      summary: { lines: 3, errors: 1, samples: 2, patients: 2 },
    })
  })
})
