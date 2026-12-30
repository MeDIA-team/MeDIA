import { dataTypeNodes, type Config } from "~/data-files/config"
import type { DataTypeMode, View } from "~/search/conditions"

/** The name of a field or of a data type in the views. A label can be empty, and a name needs a text. */
export function labelOf(item: { id: string, label: string } | undefined, id: string): string {
  return item === undefined || item.label === "" ? id : item.label
}

export function fieldLabel(config: Config, fieldId: string): string {
  return labelOf(config.filter.fields.find((field) => field.id === fieldId), fieldId)
}

export function dataTypeLabel(config: Config, dataTypeId: string): string {
  return labelOf(dataTypeNodes(config.selector.dataType).find((node) => node.id === dataTypeId), dataTypeId)
}

/** The name of the data availability columns. */
export function availabilityLabel(config: Config): string {
  const { dataAvailabilityLabel } = config.selector
  return dataAvailabilityLabel === "" ? "Data availability" : dataAvailabilityLabel
}

/** The text of a value that is an empty text. A value needs a text that a person can see and press. */
export const EMPTY_TEXT = "(empty text)"

/** The text of the choice that matches the samples without a value of a field. */
export const NO_VALUE = "(no value)"

/** The text of a value of a field in the views. */
export function valueText(value: string): string {
  return value === "" ? EMPTY_TEXT : value
}

/** The modes of the condition on data types, in the order of the views. */
export const MODE_NAMES: readonly { mode: DataTypeMode, name: string, meaning: string }[] = [
  { mode: "sample", name: "All in one sample", meaning: "A sample matches if the sample has all selected data types." },
  { mode: "patient", name: "All in one patient", meaning: "A sample matches if the sample has a selected data type, and the samples of its patient that match the other conditions have all selected data types together." },
  { mode: "any", name: "Any", meaning: "A sample matches if the sample has at least one selected data type." },
]

/** The words for the rows of a view: the word for one row, and the word for another number of rows. */
export const UNITS = { patients: ["patient", "patients"], samples: ["sample", "samples"] } as const satisfies Record<View, readonly [string, string]>
