import type { Database } from "../database/open.server"

import type { MetaFields } from "./columns"

/**
 * The names of the meta fields of each data type, which the load command collected from
 * the data entries. The config file does not define the meta fields, so the columns of
 * the meta fields come from the database file.
 */
export async function metaFields(database: Database): Promise<MetaFields> {
  const rows = await database.query("SELECT data_type, list(key ORDER BY key) AS keys FROM meta_field GROUP BY data_type ORDER BY data_type")
  return rows.map((row) => ({ dataType: row.data_type as string, keys: row.keys as string[] }))
}
