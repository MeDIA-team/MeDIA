import { describe, expect, it } from "vitest"

import { fakeStorage } from "../_storage"
import { storedTexts } from "../browser-storage"

import { COLUMNS_KEY, parseColumns, readColumns, writeColumns } from "./stored-columns"

describe("parseColumns", () => {
  it("reads the texts of the columns from a JSON array of texts", () => {
    expect(parseColumns("[\"f:sex\",\"m:[\\\"bloodTest\\\",\\\"IgE\\\"]\"]")).toEqual(["f:sex", "m:[\"bloodTest\",\"IgE\"]"])
    expect(parseColumns("[]")).toEqual([])
    expect(parseColumns("[\"\"]")).toEqual([""])
  })

  it("reads no columns from no text, which is a person who chose no columns", () => {
    expect(parseColumns(null)).toBeNull()
  })

  it.each(["", "f:sex", "[\"f:sex\"", "null", "\"f:sex\"", "{\"0\":\"f:sex\"}", "[1]", "[\"f:sex\",null]", "[[\"f:sex\"]]", "true"])("reads no columns from the text %j, which the app did not write", (text) => {
    expect(parseColumns(text)).toBeNull()
  })
})

describe("the stored columns of a view", () => {
  it("have a key for each view, which a browser keeps over versions of the app", () => {
    expect(COLUMNS_KEY).toEqual({ patients: "media.columns.patients", samples: "media.columns.samples" })
  })

  it("are the columns that the app wrote for the view, and not the columns of the other view", () => {
    const storage = fakeStorage()
    const stored = storedTexts(() => storage, null)
    expect(readColumns(stored, "samples")).toBeNull()
    expect(writeColumns(stored, "samples", ["f:sex", "a:bloodTest"])).toBe(true)
    expect(writeColumns(stored, "patients", [])).toBe(true)
    expect(readColumns(stored, "samples")).toEqual(["f:sex", "a:bloodTest"])
    expect(readColumns(stored, "patients")).toEqual([])
    expect([...storage.texts]).toEqual([["media.columns.samples", "[\"f:sex\",\"a:bloodTest\"]"], ["media.columns.patients", "[]"]])
  })

  it("are no columns after the app wrote no columns, and the storage has no text for the view", () => {
    const storage = fakeStorage({ "media.columns.samples": "[\"f:sex\"]", "media.columns.patients": "[\"f:age\"]" })
    const stored = storedTexts(() => storage, null)
    expect(writeColumns(stored, "samples", null)).toBe(true)
    expect(readColumns(stored, "samples")).toBeNull()
    expect([...storage.texts.keys()]).toEqual(["media.columns.patients"])
    expect(readColumns(stored, "patients")).toEqual(["f:age"])
  })

  it("are the columns from before if the storage is full", () => {
    const storage = fakeStorage({ "media.columns.samples": "[\"f:sex\"]" })
    const stored = storedTexts(() => storage, null)
    storage.full = true
    expect(writeColumns(stored, "samples", ["f:sex", "f:age"])).toBe(false)
    expect(readColumns(stored, "samples")).toEqual(["f:sex"])
  })

  it("are no columns for a text that the app did not write", () => {
    const stored = storedTexts(() => fakeStorage({ "media.columns.samples": "sex,age" }), null)
    expect(readColumns(stored, "samples")).toBeNull()
  })
})
