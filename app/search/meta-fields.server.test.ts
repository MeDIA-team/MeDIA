import { describe, expect, it } from "vitest"

import { exampleConfig } from "../data-files/_config"

import { withDatabase } from "./_database"
import { ENTRIES } from "./_example"
import { metaFields } from "./meta-fields.server"

describe("metaFields", () => {
  it("returns the names of the meta fields of each data type that has a meta field", async () => {
    expect(await withDatabase(exampleConfig(), ENTRIES, metaFields)).toEqual([
      { dataType: "16sSequencing", keys: ["filepath"] },
      { dataType: "bloodTest", keys: ["IgE"] },
    ])
  })

  it("returns the names in the order of the code points, and a name with any character", async () => {
    const entries = [
      { "patientId": "P1", "sampleId": "S1", "dataType": "bloodTest", "b": 1, "B": true, "\u3042 \t": "x", "\u{20BB7}": "y", "\uFF21": "z" },
      { patientId: "P1", sampleId: "S2", dataType: "bloodTest", a: null, b: 2 },
    ]
    expect(await withDatabase(exampleConfig(), entries, metaFields)).toEqual([
      // A meta field that has only unknown values is not a meta field of the data.
      { dataType: "bloodTest", keys: ["B", "b", "\u3042 \t", "\uFF21", "\u{20BB7}"] },
    ])
  })

  it("returns no meta field for data entries that have only fields", async () => {
    expect(await withDatabase(exampleConfig(), [{ patientId: "P1", sampleId: "S1", dataType: "bloodTest", sex: "male" }], metaFields)).toEqual([])
  })
})
