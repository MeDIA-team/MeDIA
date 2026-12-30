import { KEY_FIELD_IDS, dataTypeIds, dataTypeNodes, type Config, type FieldType } from "./config"

/** What the check of a data entry needs from the config file. */
export interface EntryRules {
  /** The type of each field, without `patientId`, `sampleId`, and `dataType`. */
  fieldTypes: ReadonlyMap<string, FieldType>
  /** The ids of the data types. */
  dataTypes: ReadonlySet<string>
  /** The ids of the groups of data types. */
  dataTypeGroups: ReadonlySet<string>
}

export function entryRules(config: Config): EntryRules {
  const keys: readonly string[] = KEY_FIELD_IDS
  return {
    fieldTypes: new Map(config.filter.fields.filter((field) => !keys.includes(field.id)).map((field) => [field.id, field.type])),
    dataTypes: new Set(dataTypeIds(config)),
    dataTypeGroups: new Set(dataTypeNodes(config.selector.dataType).filter((node) => node.child !== undefined).map((node) => node.id)),
  }
}

/** One parsed line of the entry file. */
export type Entry = Record<string, unknown>

const SAFE_RANGE = `from ${Number.MIN_SAFE_INTEGER} to ${Number.MAX_SAFE_INTEGER}`

/**
 * Checks one parsed line of the entry file against the rules that need only the line.
 *
 * Returns one sentence for each error. A value that is `null` is an unknown value, in
 * the same way as an absent key.
 *
 * JSON can write half of a surrogate pair as an escape sequence, and UTF-8 cannot store
 * that text. The database would store another character, so such text is an error.
 */
export function checkEntry(value: unknown, rules: EntryRules): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return ["The line is not a JSON object."]
  const entry = value as Entry
  const errors: string[] = []

  for (const key of ["patientId", "sampleId"] as const) {
    const id = entry[key]
    if (id === undefined || id === null) errors.push(`"${key}" is required.`)
    else if (typeof id !== "string") errors.push(`"${key}" is not a string.`)
    else if (id === "") errors.push(`"${key}" is an empty string.`)
    else if (!id.isWellFormed()) errors.push(`The value of "${key}" is not valid Unicode text.`)
  }

  const dataType = entry.dataType
  if (dataType === undefined || dataType === null) {
    errors.push("\"dataType\" is required.")
  } else if (typeof dataType !== "string") {
    errors.push("\"dataType\" is not a string.")
  } else if (rules.dataTypeGroups.has(dataType)) {
    errors.push(`"${dataType}" is a group of data types. "dataType" must be a data type.`)
  } else if (!rules.dataTypes.has(dataType)) {
    errors.push(`The data type "${dataType}" is not in the config file.`)
  }

  const keys: readonly string[] = KEY_FIELD_IDS
  // The loop reads only the keys of the line, so a key such as `constructor` is never
  // read from the prototype of the object.
  for (const [key, fieldValue] of Object.entries(entry)) {
    if (keys.includes(key) || fieldValue === null) continue
    if (!key.isWellFormed()) {
      errors.push("A key of the line is not valid Unicode text.")
      continue
    }
    if (typeof fieldValue === "string" && !fieldValue.isWellFormed()) {
      errors.push(`The value of "${key}" is not valid Unicode text.`)
      continue
    }
    const type = rules.fieldTypes.get(key)
    if (type === undefined) {
      if (!["string", "number", "boolean"].includes(typeof fieldValue)) {
        errors.push(`The meta field "${key}" is not a string, a number, or a boolean.`)
      } else if (typeof fieldValue === "number" && Math.abs(fieldValue) > Number.MAX_SAFE_INTEGER) {
        // JSON.parse can read a number of this size as another number.
        errors.push(`The meta field "${key}" is a number that is not ${SAFE_RANGE}. Write the value as a string.`)
      }
    } else if (type === "string") {
      if (typeof fieldValue !== "string") errors.push(`"${key}" is not a string.`)
    } else if (type === "integer") {
      if (typeof fieldValue !== "number" || !Number.isSafeInteger(fieldValue)) errors.push(`"${key}" is not an integer ${SAFE_RANGE}.`)
    } else if (typeof fieldValue !== "string" || !isDate(fieldValue)) {
      errors.push(`"${key}" is not a date in the form YYYY-MM-DD.`)
    }
  }
  return errors
}

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/** Whether the text is a date of the calendar in the form `YYYY-MM-DD`, from the year 0001 to the year 9999. */
export function isDate(text: string): boolean {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(text)
  if (match === null) return false
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  if (year < 1 || month < 1 || month > 12 || day < 1) return false
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  return day <= (month === 2 && leap ? 29 : DAYS_IN_MONTH[month - 1] ?? 0)
}
