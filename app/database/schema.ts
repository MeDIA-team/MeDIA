import { KEY_FIELD_IDS, type Config, type Field, type FieldType } from "../data-files/config"

/**
 * The version of the tables of the database file. The load command writes the number
 * into the database file. If a change to the tables makes the web server unable to read
 * a database file of the version before, then raise the number.
 */
export const DATABASE_FORMAT = 1

/** The path of the database file, from the directory in which the web server and the commands run. */
export const DATABASE_FILE = "data/media.duckdb"

const SQL_TYPE = { string: "VARCHAR", integer: "BIGINT", date: "DATE" } as const satisfies Record<FieldType, string>

export interface FieldColumn {
  field: Field
  /** The name of the column in the tables `sample` and `patient`. */
  column: string
  sqlType: (typeof SQL_TYPE)[FieldType]
}

/**
 * The columns of the fields, without `patientId`, `sampleId`, and `dataType`.
 *
 * The name of a column is the place of the field in the config file, and not the `id`
 * of the field. An `id` can have any character, and the name of a column is a part of
 * the text of a query.
 */
export function fieldColumns(config: Config): FieldColumn[] {
  const keys: readonly string[] = KEY_FIELD_IDS
  return config.filter.fields
    .filter((field) => !keys.includes(field.id))
    .map((field, index) => ({ field, column: `f${index}`, sqlType: SQL_TYPE[field.type] }))
}
