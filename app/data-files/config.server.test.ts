import { describe, expect, it } from "vitest"

import { exampleConfig } from "./_config"
import { checkConfig } from "./config.server"

/** A config that follows every rule, changed in one place. The change does not need to keep the type. */
function changed(change: (config: ReturnType<typeof loose>) => void): unknown {
  const config = loose()
  change(config)
  return config
}

interface LooseNode { [key: string]: unknown, child?: LooseNode[] }
function loose() {
  return exampleConfig() as unknown as {
    filter: { fields: Record<string, unknown>[] } & Record<string, unknown>
    selector: { dataType: LooseNode[] } & Record<string, unknown>
  } & Record<string, unknown>
}

describe("checkConfig", () => {
  it("returns no error for a config that follows every rule", () => {
    expect(checkConfig(exampleConfig())).toEqual([])
  })

  it("returns no error for a group of data types in a group, and for a group without data types", () => {
    expect(checkConfig(changed((config) => {
      config.selector.dataType.push({ id: "outer", label: "Outer", child: [{ id: "inner", label: "Inner", child: [] }] })
    }))).toEqual([])
  })

  it.each([
    ["null", null],
    ["an array", []],
    ["a string", "{}"],
    ["a number", 1],
  ])("reports %s as not an object", (_name, value) => {
    expect(checkConfig(value)).toEqual(["The config file is not an object."])
  })

  it.each<[string, unknown, string[]]>([
    [
      "no filter",
      changed((config) => { Reflect.deleteProperty(config, "filter") }),
      ["The config file has no \"filter\"."],
    ],
    [
      "no selector.dataAvailabilityLabel",
      changed((config) => { delete config.selector.dataAvailabilityLabel }),
      ["selector has no \"dataAvailabilityLabel\"."],
    ],
    [
      "an unknown key at the top",
      changed((config) => { config.extra = 1 }),
      ["The config file has the unknown key \"extra\"."],
    ],
    [
      "a field without a label",
      changed((config) => { delete config.filter.fields[3]?.label }),
      ["filter.fields[3] has no \"label\"."],
    ],
    [
      "a field with the key form",
      changed((config) => { Object.assign(config.filter.fields[3] ?? {}, { form: { type: "checkbox" } }) }),
      ["filter.fields[3] has the unknown key \"form\"."],
    ],
    [
      "a field with an unknown type",
      changed((config) => { Object.assign(config.filter.fields[4] ?? {}, { type: "number" }) }),
      ["filter.fields[4].type is not one of \"string\", \"integer\", \"date\"."],
    ],
    [
      "a field with an empty id",
      changed((config) => { Object.assign(config.filter.fields[3] ?? {}, { id: "" }) }),
      ["filter.fields[3].id is empty."],
    ],
    [
      "a field with an id that is not a string",
      changed((config) => { Object.assign(config.filter.fields[3] ?? {}, { id: 3 }) }),
      ["filter.fields[3].id is not a string."],
    ],
    [
      "fields that are not an array",
      changed((config) => { Object.assign(config.filter, { fields: {} }) }),
      ["filter.fields is not an array."],
    ],
    [
      "a data type with an unknown key in a group",
      changed((config) => { Object.assign(config.selector.dataType[0]?.child?.[1] ?? {}, { color: "red" }) }),
      ["selector.dataType[0].child[1] has the unknown key \"color\"."],
    ],
    [
      "a data type with an empty id",
      changed((config) => { Object.assign(config.selector.dataType[1] ?? {}, { id: "" }) }),
      ["selector.dataType[1].id is empty."],
    ],
    [
      "no selector",
      changed((config) => { Reflect.deleteProperty(config, "selector") }),
      ["The config file has no \"selector\"."],
    ],
    [
      "no filter.fields",
      changed((config) => { Reflect.deleteProperty(config.filter, "fields") }),
      ["filter has no \"fields\"."],
    ],
    [
      "an unknown key in filter",
      changed((config) => { config.filter.field = [] }),
      ["filter has the unknown key \"field\"."],
    ],
    [
      "no selector.dataType",
      changed((config) => { Reflect.deleteProperty(config.selector, "dataType") }),
      ["selector has no \"dataType\"."],
    ],
    [
      "an unknown key in selector",
      changed((config) => { config.selector.dataTypes = [] }),
      ["selector has the unknown key \"dataTypes\"."],
    ],
    [
      "a selector.dataAvailabilityLabel that is not a string",
      changed((config) => { config.selector.dataAvailabilityLabel = null }),
      ["selector.dataAvailabilityLabel is not a string."],
    ],
    [
      "a field without an id",
      changed((config) => { delete config.filter.fields[3]?.id }),
      ["filter.fields[3] has no \"id\"."],
    ],
    [
      "a field without a type",
      changed((config) => { delete config.filter.fields[3]?.type }),
      ["filter.fields[3] has no \"type\"."],
    ],
    [
      "a field with a label that is not a string",
      changed((config) => { Object.assign(config.filter.fields[3] ?? {}, { label: 3 }) }),
      ["filter.fields[3].label is not a string."],
    ],
    [
      "a data type without an id in a group",
      changed((config) => { delete config.selector.dataType[0]?.child?.[1]?.id }),
      ["selector.dataType[0].child[1] has no \"id\"."],
    ],
    [
      "a data type without a label",
      changed((config) => { delete config.selector.dataType[1]?.label }),
      ["selector.dataType[1] has no \"label\"."],
    ],
    [
      "a data type with a label that is not a string",
      changed((config) => { Object.assign(config.selector.dataType[1] ?? {}, { label: null }) }),
      ["selector.dataType[1].label is not a string."],
    ],
  ])("reports %s", (_name, config, errors) => {
    expect(checkConfig(config)).toEqual(errors)
  })

  it.each(["patientId", "sampleId", "dataType"])("reports a config without the field %s", (id) => {
    const config = changed((loose) => {
      loose.filter.fields = loose.filter.fields.filter((field) => field.id !== id)
    })
    expect(checkConfig(config)).toEqual([`filter.fields has no field with the id "${id}".`])
  })

  it.each(["patientId", "sampleId", "dataType"])("reports the field %s with a type other than string", (id) => {
    const config = changed((loose) => {
      Object.assign(loose.filter.fields.find((field) => field.id === id) ?? {}, { type: "integer" })
    })
    expect(checkConfig(config)).toEqual([`The type of the field "${id}" is "integer". The type must be "string".`])
  })

  it("reports an id that two fields have", () => {
    const config = changed((loose) => {
      loose.filter.fields.push({ id: "sex", label: "Sex at birth", type: "string" })
    })
    expect(checkConfig(config)).toEqual(["The id \"sex\" is in filter.fields 2 times."])
  })

  it("reports an id that a data type has in one group and another data type has in another group", () => {
    const config = changed((loose) => {
      loose.selector.dataType.push({ id: "other", label: "Other", child: [{ id: "16sSequencing", label: "16S" }] })
    })
    expect(checkConfig(config)).toEqual(["The id \"16sSequencing\" is in selector.dataType 2 times."])
  })

  it("reports an id that a group and a data type have", () => {
    const config = changed((loose) => {
      loose.selector.dataType.push({ id: "microbiome", label: "Microbiome data" })
    })
    expect(checkConfig(config)).toEqual(["The id \"microbiome\" is in selector.dataType 2 times."])
  })

  it("reports an id that a field and a data type have", () => {
    const config = changed((loose) => {
      loose.selector.dataType.push({ id: "sex", label: "Sex" }, { id: "group", label: "Group", child: [{ id: "patientId", label: "Patient" }] })
    })
    expect(checkConfig(config)).toEqual([
      "The id \"sex\" is in filter.fields and in selector.dataType.",
      "The id \"patientId\" is in filter.fields and in selector.dataType.",
    ])
  })

  it("returns no error if a group of data types and a field have the same id", () => {
    const config = changed((loose) => {
      loose.selector.dataType.push({ id: "age", label: "Age", child: [{ id: "ageData", label: "Age data" }] })
    })
    expect(checkConfig(config)).toEqual([])
  })

  it("reports an id and a label with half of a surrogate pair, which UTF-8 cannot store", () => {
    // JSON can write half of a surrogate pair as an escape sequence.
    const config = JSON.parse(JSON.stringify(exampleConfig()).replace("\"sex\"", "\"se\\ud800x\"").replace("\"Blood test\"", "\"Blood\\udc00\"")) as unknown
    expect(checkConfig(config)).toEqual([
      "filter.fields[3].id is not valid Unicode text.",
      "selector.dataType[1].label is not valid Unicode text.",
    ])
  })

  it("returns no error for an id with a character outside the Basic Multilingual Plane", () => {
    expect(checkConfig(changed((config) => {
      config.selector.dataType.push({ id: "\u{20BB7}", label: "\u{1F9EA}" })
    }))).toEqual([])
  })

  it("reports every error, not only the first error", () => {
    const config = changed((loose) => {
      delete loose.filter.fields[3]?.label
      Object.assign(loose.filter.fields[4] ?? {}, { type: "number" })
      loose.filter.fields = loose.filter.fields.filter((field) => field.id !== "sampleId")
    })
    expect(checkConfig(config)).toEqual([
      "filter.fields[2] has no \"label\".",
      "filter.fields[3].type is not one of \"string\", \"integer\", \"date\".",
    ])
  })

  it("has fields and data types with the id of a property of every object", () => {
    const config = changed((loose) => {
      loose.filter.fields.push({ id: "constructor", label: "Constructor", type: "string" }, { id: "__proto__", label: "Proto", type: "date" })
      loose.selector.dataType.push({ id: "toString", label: "To string" }, { id: "valueOf", label: "Value of" })
    })
    expect(checkConfig(config)).toEqual([])
  })
})
