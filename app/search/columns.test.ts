import { describe, expect, it } from "vitest"

import { exampleConfig } from "../data-files/_config"
import type { Config } from "../data-files/config"

import {
  allColumns,
  checkState,
  chosenColumns,
  columnFields,
  columnToken,
  defaultColumns,
  nodeColumns,
  pressed,
  readToken,
  sameColumns,
  shownCount,
  sortAfter,
  tokensOf,
  type MetaFields,
} from "./columns"
import type { Column, SortKey } from "./conditions"

const CONFIG = exampleConfig()
const META_FIELDS: MetaFields = [
  { dataType: "16sSequencing", keys: ["filepath", "library"] },
  { dataType: "bloodTest", keys: ["IgE"] },
]

const field = (id: string): Column => ({ kind: "field", field: id })
const available = (dataType: string): Column => ({ kind: "availability", dataType })
const meta = (dataType: string, key: string): Column => ({ kind: "meta", dataType, key })

const ALL: Column[] = [
  field("patientId"),
  field("sampleId"),
  field("sex"),
  field("age"),
  field("samplingDate"),
  available("16sSequencing"),
  meta("16sSequencing", "filepath"),
  meta("16sSequencing", "library"),
  available("metagenomeSequencing"),
  available("bloodTest"),
  meta("bloodTest", "IgE"),
]
const SEQUENCING = [available("16sSequencing"), meta("16sSequencing", "filepath"), meta("16sSequencing", "library")]

describe("columnToken", () => {
  it("writes a text for each kind of column and for the number of matching samples", () => {
    expect(columnToken(field("age"))).toBe("f:age")
    expect(columnToken(available("bloodTest"))).toBe("a:bloodTest")
    expect(columnToken(meta("16sSequencing", "filepath"))).toBe("m:[\"16sSequencing\",\"filepath\"]")
    expect(columnToken({ kind: "matchingSamples" })).toBe("n")
  })

  it("writes another text for a meta field whose two parts have the characters of the text", () => {
    // Without the JSON array, the two columns would have the same text.
    expect(columnToken(meta("a", "b\",\"c"))).not.toBe(columnToken(meta("a\",\"b", "c")))
    expect(columnToken(field("a:b"))).not.toBe(columnToken(available("b")))
  })
})

describe("readToken", () => {
  it.each<SortKey>([
    field("age"),
    field(""),
    field("a:b"),
    available("bloodTest"),
    meta("16sSequencing", "filepath"),
    meta("f:a\"]", "\",\""),
    meta("", ""),
    { kind: "matchingSamples" },
  ])("reads the text that columnToken wrote: %j", (key) => {
    expect(readToken(columnToken(key))).toEqual(key)
  })

  it.each(["", "sex", "N", "nn", "x:sex", "m:not-json", "m:[\"bloodTest\"]", "m:[\"a\",\"b\",\"c\"]", "m:[\"a\",1]", "m:{\"0\":\"a\",\"1\":\"b\"}", "m:\"ab\""])("reads no column from the text %j", (token) => {
    expect(readToken(token)).toBeNull()
  })
})

describe("allColumns", () => {
  it("has the fields without dataType in the order of the config file, and then the columns of each data type in the order of the tree", () => {
    expect(allColumns(CONFIG, META_FIELDS)).toEqual(ALL)
    expect(columnFields(CONFIG).map((one) => one.id)).toEqual(["patientId", "sampleId", "sex", "age", "samplingDate"])
  })

  it("has only the data availability column for a data type without a meta field", () => {
    expect(allColumns(CONFIG, []).slice(5)).toEqual([available("16sSequencing"), available("metagenomeSequencing"), available("bloodTest")])
  })
})

describe("nodeColumns", () => {
  const [microbiome, bloodTest] = CONFIG.selector.dataType
  if (microbiome === undefined || bloodTest === undefined) throw new Error("The config file has no two items.")

  it("has the data availability column of a data type, or the columns of its meta fields", () => {
    expect(nodeColumns(META_FIELDS, bloodTest, "availability")).toEqual([available("bloodTest")])
    expect(nodeColumns(META_FIELDS, bloodTest, "meta")).toEqual([meta("bloodTest", "IgE")])
    expect(nodeColumns([], bloodTest, "availability")).toEqual([available("bloodTest")])
    expect(nodeColumns([], bloodTest, "meta")).toEqual([])
  })

  it("has the columns of one kind of every data type of a group, also of a group in the group", () => {
    expect(nodeColumns(META_FIELDS, microbiome, "availability")).toEqual([available("16sSequencing"), available("metagenomeSequencing")])
    expect(nodeColumns(META_FIELDS, microbiome, "meta")).toEqual([meta("16sSequencing", "filepath"), meta("16sSequencing", "library")])
    const outer = { id: "outer", label: "", child: [{ id: "inner", label: "", child: [{ id: "bloodTest", label: "" }] }, { id: "16sSequencing", label: "" }] }
    expect(nodeColumns(META_FIELDS, outer, "availability")).toEqual([available("bloodTest"), available("16sSequencing")])
    expect(nodeColumns(META_FIELDS, outer, "meta")).toEqual([meta("bloodTest", "IgE"), meta("16sSequencing", "filepath"), meta("16sSequencing", "library")])
  })

  it("has no column for a group without a data type", () => {
    const empty = { id: "empty", label: "", child: [] }
    expect(nodeColumns(META_FIELDS, empty, "availability")).toEqual([])
    expect(nodeColumns(META_FIELDS, empty, "meta")).toEqual([])
  })
})

describe("defaultColumns", () => {
  it("are every field except dataType, and the Patients view also has no sampleId", () => {
    expect(defaultColumns(CONFIG, "samples")).toEqual([field("patientId"), field("sampleId"), field("sex"), field("age"), field("samplingDate")])
    expect(defaultColumns(CONFIG, "patients")).toEqual([field("patientId"), field("sex"), field("age"), field("samplingDate")])
  })
})

describe("chosenColumns", () => {
  const chosen = (tokens: readonly string[] | null, config: Config = CONFIG, metaFields: MetaFields = META_FIELDS) => chosenColumns(config, metaFields, "samples", tokens)

  it("are the default columns of the view for a person who chose no columns", () => {
    expect(chosen(null)).toEqual(defaultColumns(CONFIG, "samples"))
    expect(chosenColumns(CONFIG, META_FIELDS, "patients", null)).toEqual(defaultColumns(CONFIG, "patients"))
  })

  it("are no column for the choice of no column, which differs from a person who chose no columns", () => {
    expect(chosen([])).toEqual([])
  })

  it("are the columns of the texts in the order of the columns of a table, and each column one time", () => {
    const tokens = ["m:[\"bloodTest\",\"IgE\"]", "a:bloodTest", "m:[\"16sSequencing\",\"library\"]", "f:age", "a:16sSequencing", "f:patientId", "f:age"]
    expect(chosen(tokens)).toEqual([field("patientId"), field("age"), available("16sSequencing"), meta("16sSequencing", "library"), available("bloodTest"), meta("bloodTest", "IgE")])
  })

  it("can have the column sampleId in the Patients view", () => {
    expect(chosenColumns(CONFIG, META_FIELDS, "patients", ["f:sampleId"])).toEqual([field("sampleId")])
  })

  it.each([
    ["a field that the config file does not have", "f:height"],
    ["the field dataType", "f:dataType"],
    ["a group of data types", "a:microbiome"],
    ["a data type that the config file does not have", "a:genome"],
    ["a meta field of another data type", "m:[\"bloodTest\",\"filepath\"]"],
    ["the number of matching samples", "n"],
    ["a text that is not a column", "sex"],
    ["an empty text", ""],
  ])("ignores %s, because the storage of a browser can have a column from before a load command", (_, token) => {
    expect(chosen([token, "f:sex"])).toEqual([field("sex")])
    expect(chosen([token])).toEqual([])
  })

  it("ignores a meta field that the loaded data entries do not have", () => {
    const token = "m:[\"16sSequencing\",\"filepath\"]"
    expect(chosen([token])).toEqual([meta("16sSequencing", "filepath")])
    expect(chosen([token], CONFIG, [{ dataType: "bloodTest", keys: ["filepath"] }])).toEqual([])
    expect(chosen([token], CONFIG, [])).toEqual([])
  })
})

describe("tokensOf", () => {
  it("are the texts of the columns, which chosenColumns reads as the same columns", () => {
    const columns = [field("age"), available("bloodTest"), meta("bloodTest", "IgE")]
    expect(tokensOf(CONFIG, "samples", columns)).toEqual(["f:age", "a:bloodTest", "m:[\"bloodTest\",\"IgE\"]"])
    expect(tokensOf(CONFIG, "samples", [])).toEqual([])
  })

  it("are null for the default columns of the view, so that the browser stores no columns", () => {
    expect(tokensOf(CONFIG, "samples", defaultColumns(CONFIG, "samples"))).toBeNull()
    expect(tokensOf(CONFIG, "patients", defaultColumns(CONFIG, "patients"))).toBeNull()
  })

  it("are not null for the default columns of the other view", () => {
    expect(tokensOf(CONFIG, "patients", defaultColumns(CONFIG, "samples"))).toEqual(["f:patientId", "f:sampleId", "f:sex", "f:age", "f:samplingDate"])
    expect(tokensOf(CONFIG, "samples", defaultColumns(CONFIG, "patients"))).toEqual(["f:patientId", "f:sex", "f:age", "f:samplingDate"])
  })

  it("are not null for the default columns with one more column or one column less", () => {
    expect(tokensOf(CONFIG, "patients", [...defaultColumns(CONFIG, "patients"), available("bloodTest")])).toHaveLength(5)
    expect(tokensOf(CONFIG, "patients", defaultColumns(CONFIG, "patients").slice(0, 3))).toHaveLength(3)
    expect(tokensOf(CONFIG, "patients", [field("patientId"), field("sex"), field("age"), available("bloodTest")])).toHaveLength(4)
  })
})

describe("sameColumns", () => {
  it("is true only for the same columns in the same order", () => {
    expect(sameColumns([], [])).toBe(true)
    expect(sameColumns([field("age"), available("age")], [field("age"), available("age")])).toBe(true)
    expect(sameColumns([field("age"), field("sex")], [field("sex"), field("age")])).toBe(false)
    expect(sameColumns([field("age")], [field("age"), field("sex")])).toBe(false)
    expect(sameColumns([field("age"), field("sex")], [field("age")])).toBe(false)
    expect(sameColumns([field("age")], [available("age")])).toBe(false)
  })
})

describe("checkState", () => {
  it("is on for a checkbox with all its columns in the table, off with none, and mixed with a part", () => {
    expect(checkState([field("age"), ...SEQUENCING], SEQUENCING)).toBe("on")
    expect(checkState([field("age")], SEQUENCING)).toBe("off")
    expect(checkState([], SEQUENCING)).toBe("off")
    expect(checkState([meta("16sSequencing", "library")], SEQUENCING)).toBe("mixed")
    expect(checkState(SEQUENCING.slice(0, 2), SEQUENCING)).toBe("mixed")
  })

  it("is on or off for the checkbox of one column", () => {
    expect(checkState(ALL, [field("age")])).toBe("on")
    expect(checkState([available("age")], [field("age")])).toBe("off")
  })

  it("is off for a checkbox without a column", () => {
    expect(checkState(ALL, [])).toBe("off")
  })

  it("counts the columns of the checkbox that the table shows", () => {
    expect(shownCount([field("age"), ...SEQUENCING.slice(1)], SEQUENCING)).toBe(2)
    expect(shownCount([], SEQUENCING)).toBe(0)
    expect(shownCount(ALL, SEQUENCING)).toBe(3)
  })
})

describe("pressed", () => {
  it("shows every column of a checkbox that is off, in the order of the columns of a table", () => {
    expect(pressed(ALL, [field("age"), available("bloodTest")], SEQUENCING)).toEqual([field("age"), ...SEQUENCING, available("bloodTest")])
    expect(pressed(ALL, [], [field("sex")])).toEqual([field("sex")])
  })

  it("shows every column of a checkbox that is mixed, and does not remove the columns of the mix", () => {
    expect(pressed(ALL, [meta("16sSequencing", "library"), field("age")], SEQUENCING)).toEqual([field("age"), ...SEQUENCING])
  })

  it("removes every column of a checkbox that is on, and keeps the other columns", () => {
    expect(pressed(ALL, [field("age"), ...SEQUENCING, available("bloodTest")], SEQUENCING)).toEqual([field("age"), available("bloodTest")])
    expect(pressed(ALL, [field("age"), field("sex")], [field("age")])).toEqual([field("sex")])
    expect(pressed(ALL, [field("age")], [field("age")])).toEqual([])
  })

  it("does not keep a column that the data do not have", () => {
    expect(pressed(ALL, [field("height"), field("age")], [field("sex")])).toEqual([field("sex"), field("age")])
  })
})

describe("sortAfter", () => {
  const byAge = { by: field("age"), descending: true }

  it("keeps the sort order by a column that the table shows", () => {
    expect(sortAfter([field("sex"), field("age")], byAge)).toBe(byAge)
    expect(sortAfter([], null)).toBeNull()
  })

  it("is the default order if the table does not show the column of the sort order any more", () => {
    expect(sortAfter([field("sex")], byAge)).toBeNull()
    expect(sortAfter([], byAge)).toBeNull()
    expect(sortAfter([available("age")], byAge)).toBeNull()
    expect(sortAfter([meta("16sSequencing", "library")], { by: meta("16sSequencing", "filepath"), descending: false })).toBeNull()
  })

  it("keeps the sort order by the number of matching samples, which is not a chosen column", () => {
    const byMatching = { by: { kind: "matchingSamples" as const }, descending: false }
    expect(sortAfter([], byMatching)).toBe(byMatching)
  })
})
