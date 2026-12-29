import * as fc from "fast-check"

import { text } from "../data-files/_arbitraries"
import { dataTypeNodes, type Config } from "../data-files/config"

import type { MetaFields } from "./columns"
import type { Column } from "./conditions"

/** The `id` values of the data types of a config file, without the groups, in the order of the tree. */
export function leaves(config: Config): string[] {
  return dataTypeNodes(config.selector.dataType).filter((node) => node.child === undefined).map((node) => node.id)
}

/** Meta fields of some of the data types. The names can be the same as an `id` of the config file. */
export function metaFieldsOf(config: Config): fc.Arbitrary<MetaFields> {
  return fc.tuple(...leaves(config).map((dataType) => fc.uniqueArray(fc.oneof(text(), fc.constantFrom(...leaves(config))), { maxLength: 3 }).map((keys) => ({ dataType, keys }))))
    .map((all) => all.filter((item) => item.keys.length > 0))
}

/**
 * Every column that the data have, in the order of the columns of a table: the fields
 * without `dataType`, and then, for each data type, the data availability column and the
 * meta fields. The tests count the expected columns with this function, and not with the
 * code of the app.
 */
export function expectedColumns(config: Config, metaFields: MetaFields): Column[] {
  return [
    ...config.filter.fields.filter((field) => field.id !== "dataType").map((field): Column => ({ kind: "field", field: field.id })),
    ...leaves(config).flatMap((dataType): Column[] => [
      { kind: "availability", dataType },
      ...(metaFields.find((item) => item.dataType === dataType)?.keys ?? []).map((key): Column => ({ kind: "meta", dataType, key })),
    ]),
  ]
}
