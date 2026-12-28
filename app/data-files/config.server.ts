import { Ajv, type ErrorObject } from "ajv"

import schema from "../config.schema.json"

import { KEY_FIELD_IDS, dataTypeNodes, type Config } from "./config"

const matchesSchema = new Ajv({ allErrors: true }).compile(schema)

/**
 * Checks a parsed config file against the JSON Schema and the rules of the config file.
 *
 * Returns one sentence for each error. If the result is empty, then the value is a
 * `Config`. The rules need the shape that the JSON Schema defines, so the function
 * checks the rules only if the value matches the JSON Schema.
 */
export function checkConfig(value: unknown): string[] {
  if (!matchesSchema(value)) return (matchesSchema.errors ?? []).map(sentence)
  const config = value as unknown as Config

  const errors = illFormedTexts(value, "")
  const fields = config.filter.fields
  for (const id of KEY_FIELD_IDS) {
    const field = fields.find((candidate) => candidate.id === id)
    if (field === undefined) {
      errors.push(`filter.fields has no field with the id "${id}".`)
    } else if (field.type !== "string") {
      errors.push(`The type of the field "${id}" is "${field.type}". The type must be "string".`)
    }
  }
  for (const [id, count] of repeated(fields.map((field) => field.id))) {
    errors.push(`The id "${id}" is in filter.fields ${count} times.`)
  }
  const nodes = dataTypeNodes(config.selector.dataType)
  for (const [id, count] of repeated(nodes.map((node) => node.id))) {
    errors.push(`The id "${id}" is in selector.dataType ${count} times.`)
  }
  // A group of data types is not a column of the TSV export, so the rule is only for the data types.
  const fieldIds = new Set(fields.map((field) => field.id))
  const dataTypeIds = new Set(nodes.filter((node) => node.child === undefined).map((node) => node.id))
  for (const id of dataTypeIds) {
    if (fieldIds.has(id)) errors.push(`The id "${id}" is in filter.fields and in selector.dataType.`)
  }
  return errors
}

/**
 * One sentence for each text of the config file that is not valid Unicode text.
 *
 * JSON can write half of a surrogate pair as an escape sequence, and UTF-8 cannot store
 * that text. The database would store another character, so an `id` with such text would
 * differ from the `dataType` of the data entries.
 */
function illFormedTexts(value: unknown, place: string): string[] {
  if (typeof value === "string") return value.isWellFormed() ? [] : [`${place} is not valid Unicode text.`]
  if (Array.isArray(value)) return value.flatMap((item, index) => illFormedTexts(item, `${place}[${index}]`))
  if (typeof value !== "object" || value === null) return []
  return Object.entries(value).flatMap(([key, item]) => illFormedTexts(item, place === "" ? key : `${place}.${key}`))
}

/** The values that are in the list more than one time, with the number of times. */
function repeated(values: readonly string[]): [string, number][] {
  const counts = new Map<string, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts].filter(([, count]) => count > 1)
}

/** One error of the JSON Schema as a sentence, with the place in the form `filter.fields[3].type`. */
function sentence(error: ErrorObject): string {
  const place = error.instancePath
    .split("/")
    .slice(1)
    .map((token) => token.replaceAll("~1", "/").replaceAll("~0", "~"))
    .map((token, index) => (/^\d+$/.test(token) ? `[${token}]` : index === 0 ? token : `.${token}`))
    .join("")
  const subject = place === "" ? "The config file" : place
  const params = error.params as Record<string, unknown>
  switch (error.keyword) {
    case "required":
      return `${subject} has no "${String(params.missingProperty)}".`
    case "additionalProperties":
      return `${subject} has the unknown key "${String(params.additionalProperty)}".`
    case "enum":
      return `${subject} is not one of ${(params.allowedValues as unknown[]).map((allowed) => JSON.stringify(allowed)).join(", ")}.`
    case "type":
      return `${subject} is not ${params.type === "string" ? "a" : "an"} ${String(params.type)}.`
    case "minLength":
      return `${subject} is empty.`
    default:
      return `${subject} ${error.message ?? "is not valid"}.`
  }
}
