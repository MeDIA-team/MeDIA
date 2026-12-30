import * as fc from "fast-check"
import { describe, expect, it } from "vitest"

import { fakeStorage } from "../_storage"
import { storedTexts } from "../browser-storage"
import { text } from "../data-files/_arbitraries"

import { SELECTED_KEY, parseSelected, readSelected, selectedText } from "./stored-selection"

describe("parseSelected", () => {
  it("reads the ids from a JSON array of texts", () => {
    expect(parseSelected("[\"P2\",\"P1\"]")).toEqual(["P2", "P1"])
    expect(parseSelected("[\"\"]")).toEqual([""])
    expect(parseSelected("[]")).toEqual([])
  })

  it("reads an id one time, at its first place", () => {
    expect(parseSelected("[\"P2\",\"P1\",\"P2\"]")).toEqual(["P2", "P1"])
  })

  it("reads no id from no text, which is a person who selected no row", () => {
    expect(parseSelected(null)).toEqual([])
  })

  it.each(["", "P1", "[\"P1\"", "null", "\"P1\"", "{\"0\":\"P1\"}", "[1]", "[\"P1\",null]", "[[\"P1\"]]", "true"])("reads no id from the text %j, which the app did not write", (stored) => {
    expect(parseSelected(stored)).toEqual([])
  })
})

describe("selectedText", () => {
  it("is no text for no id, so that the storage has no key for a person who selected no row", () => {
    expect(selectedText([])).toBeNull()
  })

  it("is a text that parseSelected reads as the same ids, for an id with any character", async () => {
    await fc.assert(fc.property(fc.uniqueArray(text(), { maxLength: 8 }), (ids) => {
      expect(parseSelected(selectedText(ids))).toEqual(ids)
    }))
  })
})

describe("the stored selected rows of a view", () => {
  it("have a key for each view, which a browser keeps over versions of the app", () => {
    expect(SELECTED_KEY).toEqual({ patients: "media.selected.patients", samples: "media.selected.samples" })
  })

  it("are the rows of the view, and not the rows of the other view", () => {
    const storage = fakeStorage({ "media.selected.patients": "[\"P2\",\"P1\"]", "media.selected.samples": "[\"S1\"]" })
    const stored = storedTexts(() => storage, null)
    expect(readSelected(stored, "patients")).toEqual(["P2", "P1"])
    expect(readSelected(stored, "samples")).toEqual(["S1"])
  })

  it("are no rows for a view without a text, also if the other view has a text", () => {
    const stored = storedTexts(() => fakeStorage({ "media.selected.samples": "[\"S1\"]" }), null)
    expect(readSelected(stored, "patients")).toEqual([])
  })

  it("are no rows for a text that the app did not write", () => {
    const stored = storedTexts(() => fakeStorage({ "media.selected.patients": "P1,P2" }), null)
    expect(readSelected(stored, "patients")).toEqual([])
  })
})
