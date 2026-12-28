/** The type of a field. The type decides the kind of condition that the field has. */
export type FieldType = "string" | "integer" | "date"

export interface Field {
  id: string
  label: string
  type: FieldType
}

/** An item of the tree of the data types. An item with `child` is a group of data types. */
export interface DataTypeNode {
  id: string
  label: string
  child?: DataTypeNode[]
}

export interface Config {
  filter: { fields: Field[] }
  selector: { dataAvailabilityLabel: string, dataType: DataTypeNode[] }
}

/** The fields that every config file has. The app creates the samples and the patients from these fields. */
export const KEY_FIELD_IDS = ["patientId", "sampleId", "dataType"] as const

/** Every item of the tree of the data types, parents before children. */
export function dataTypeNodes(tree: readonly DataTypeNode[]): DataTypeNode[] {
  return tree.flatMap((node) => [node, ...dataTypeNodes(node.child ?? [])])
}
