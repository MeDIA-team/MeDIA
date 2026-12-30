import { describe, expect, it } from "vitest"

import { exampleConfig } from "./_config"
import { checkEntry, entryRules } from "./entry"

const rules = entryRules(exampleConfig())
const KEYS = { patientId: "P001", sampleId: "S001", dataType: "bloodTest" }
const check = (entry: unknown) => checkEntry(entry, rules)

describe("checkEntry", () => {
  it("returns no error for an entry that has only the three required keys", () => {
    expect(check(KEYS)).toEqual([])
  })

  it("returns no error for an entry that has every field and meta fields of each type", () => {
    expect(check({
      ...KEYS,
      "sex": "female",
      "age": 34,
      "samplingDate": "2020-04-01",
      "filepath": "/data/S001.fastq.gz",
      "IgE (IU/mL)": 1200.5,
      "再検査": false,
    })).toEqual([])
  })

  it.each(["sex", "age", "samplingDate", "filepath"])("returns no error if %s is null", (key) => {
    expect(check({ ...KEYS, [key]: null })).toEqual([])
  })

  it.each([0, -1, 1e3, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER])("accepts the integer %d", (age) => {
    expect(check({ ...KEYS, age })).toEqual([])
  })

  it.each(["2020-02-29", "2000-02-29", "0001-01-01", "9999-12-31", "2021-01-31", "2021-04-30"])("accepts the date %s", (samplingDate) => {
    expect(check({ ...KEYS, samplingDate })).toEqual([])
  })

  it("accepts an empty string as the value of a string field", () => {
    expect(check({ ...KEYS, sex: "" })).toEqual([])
  })

  it("accepts a data type that is in a group", () => {
    expect(check({ ...KEYS, dataType: "16sSequencing" })).toEqual([])
  })

  it("handles a key with the name of a property of every object as a meta field", () => {
    // JSON.parse creates the key `__proto__` as a property of the object itself.
    const entry: unknown = JSON.parse(`{"patientId": "P001", "sampleId": "S001", "dataType": "bloodTest", "__proto__": "a", "constructor": 1, "toString": true}`)
    expect(check(entry)).toEqual([])
    const broken: unknown = JSON.parse(`{"patientId": "P001", "sampleId": "S001", "dataType": "bloodTest", "__proto__": [], "constructor": {}}`)
    expect(check(broken)).toEqual([
      "The meta field \"__proto__\" is not a string, a number, or a boolean.",
      "The meta field \"constructor\" is not a string, a number, or a boolean.",
    ])
  })

  it.each([[null], [[]], ["{}"], [3], [true]])("reports %j as not a JSON object", (value) => {
    expect(check(value)).toEqual(["The line is not a JSON object."])
  })

  it.each(["patientId", "sampleId", "dataType"])("reports an entry in which %s is absent, null, or not a string", (key) => {
    const { [key as keyof typeof KEYS]: _removed, ...rest } = KEYS
    expect(check(rest)).toEqual([`"${key}" is required.`])
    expect(check({ ...KEYS, [key]: null })).toEqual([`"${key}" is required.`])
    expect(check({ ...KEYS, [key]: 12 })).toEqual([`"${key}" is not a string.`])
    expect(check({ ...KEYS, [key]: ["P001"] })).toEqual([`"${key}" is not a string.`])
  })

  it.each(["patientId", "sampleId"])("reports an entry in which %s is an empty string", (key) => {
    expect(check({ ...KEYS, [key]: "" })).toEqual([`"${key}" is an empty string.`])
  })

  it("reports a data type that the config file does not have", () => {
    expect(check({ ...KEYS, dataType: "genome" })).toEqual(["The data type \"genome\" is not in the config file."])
    expect(check({ ...KEYS, dataType: "" })).toEqual(["The data type \"\" is not in the config file."])
    expect(check({ ...KEYS, dataType: "BloodTest" })).toEqual(["The data type \"BloodTest\" is not in the config file."])
  })

  it("reports the id of a group of data types as the data type", () => {
    expect(check({ ...KEYS, dataType: "microbiome" })).toEqual(["\"microbiome\" is a group of data types. \"dataType\" must be a data type."])
  })

  it.each([[1], [true], [["female"]], [{ value: "female" }]])("reports %j as the value of a string field", (sex) => {
    expect(check({ ...KEYS, sex })).toEqual(["\"sex\" is not a string."])
  })

  it.each([["34"], [1.5], [2 ** 53], [-(2 ** 53)], [true], [[34]]])("reports %j as the value of an integer field", (age) => {
    expect(check({ ...KEYS, age })).toEqual(["\"age\" is not an integer from -9007199254740991 to 9007199254740991."])
  })

  it.each([2 ** 53, -(2 ** 53), 1e23, Infinity, -Infinity])("reports the number %d as the value of a meta field, because JSON.parse can change a number of this size", (barcode) => {
    expect(check({ ...KEYS, barcode })).toEqual(["The meta field \"barcode\" is a number that is not from -9007199254740991 to 9007199254740991. Write the value as a string."])
  })

  it.each([Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER, 0.1, 1e-7, String(2 ** 53)])("accepts %j as the value of a meta field", (barcode) => {
    expect(check({ ...KEYS, barcode })).toEqual([])
  })

  it.each([
    ["2021-02-29"],
    ["1900-02-29"],
    ["2020-13-01"],
    ["2020-00-10"],
    ["2020-01-00"],
    ["2020-04-31"],
    ["2020-1-1"],
    ["20200101"],
    ["2020/01/01"],
    ["2020-01-01T00:00:00"],
    [" 2020-01-01"],
    ["2020-01-01\n"],
    ["0000-01-01"],
    ["２０２０-01-01"],
    [""],
    [20200101],
    [true],
  ])("reports %j as the value of a date field", (samplingDate) => {
    expect(check({ ...KEYS, samplingDate })).toEqual(["\"samplingDate\" is not a date in the form YYYY-MM-DD."])
  })

  it.each([[[]], [["a"]], [{}], [{ path: "a" }]])("reports %j as the value of a meta field", (value) => {
    expect(check({ ...KEYS, filepath: value })).toEqual(["The meta field \"filepath\" is not a string, a number, or a boolean."])
  })

  it("reports a key and a value with half of a surrogate pair, which UTF-8 cannot store", () => {
    // JSON can write half of a surrogate pair as an escape sequence.
    const entry: unknown = JSON.parse(`{"patientId": "P\\ud800", "sampleId": "S001", "dataType": "bloodTest", "sex": "\\udc00x", "note\\ud83d": "a", "memo": "\\ud83d"}`)
    expect(check(entry)).toEqual([
      "The value of \"patientId\" is not valid Unicode text.",
      "The value of \"sex\" is not valid Unicode text.",
      "A key of the line is not valid Unicode text.",
      "The value of \"memo\" is not valid Unicode text.",
    ])
    const pair: unknown = JSON.parse(`{"patientId": "P\\ud83d\\ude00", "sampleId": "S001", "dataType": "bloodTest", "note\\ud83d\\ude00": "\\ud83d\\ude00"}`)
    expect(check(pair)).toEqual([])
  })

  it("reports every error of an entry: the required keys first, and then the other keys in the order of the line", () => {
    expect(check({ samplingDate: "2020", filepath: [], dataType: "microbiome", age: "1", sampleId: "" })).toEqual([
      "\"patientId\" is required.",
      "\"sampleId\" is an empty string.",
      "\"microbiome\" is a group of data types. \"dataType\" must be a data type.",
      "\"samplingDate\" is not a date in the form YYYY-MM-DD.",
      "The meta field \"filepath\" is not a string, a number, or a boolean.",
      "\"age\" is not an integer from -9007199254740991 to 9007199254740991.",
    ])
  })
})
