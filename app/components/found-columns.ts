import type { DataTypeNode } from "~/data-files/config"
import { nodeColumns, type MetaFields } from "~/search/columns"
import type { Column } from "~/search/conditions"

import { labelOf, valueText } from "./labels"

/** Tells whether a name has the text that a person entered. */
export type Finds = (name: string) => boolean

function lowerAscii(text: string): string {
  return text.replace(/[A-Z]/g, (letter) => letter.toLowerCase())
}

/** Finds a text in a name without regard to the case of the letters `A` to `Z`, as the search for the values of a field does. */
export function findsText(text: string): Finds {
  const lowered = lowerAscii(text)
  return (name) => lowerAscii(name).includes(lowered)
}

/** The two trees of the Columns pane: the data availability columns, and the columns of the meta fields. */
type Kind = "availability" | "meta"

/**
 * Whether a person who looks for the text means the meta field itself. The header of the
 * table is `<data type>: <meta field>`, so a text can also have a part of the two names. A
 * text in the name of the data type alone means the data type.
 */
function findsMetaField(dataType: string, key: string, finds: Finds): boolean {
  return finds(valueText(key)) || (!finds(dataType) && finds(`${dataType}: ${valueText(key)}`))
}

/**
 * The columns of an item of a tree that stay in the list for a text.
 *
 * An item with the text in its name keeps every column below the item, because a person
 * who enters the name of a group looks for the columns of the group.
 *
 * @param finds The text, or `null` without a text. Without a text, every column is in the list.
 */
export function foundColumns(metaFields: MetaFields, node: DataTypeNode, kind: Kind, finds: Finds | null): Column[] {
  const label = labelOf(node, node.id)
  if (finds === null || finds(label)) return nodeColumns(metaFields, node, kind)
  if (node.child !== undefined) return node.child.flatMap((child) => foundColumns(metaFields, child, kind, finds))
  return nodeColumns(metaFields, node, kind).filter((column) => column.kind === "meta" && findsMetaField(label, column.key, finds))
}

/**
 * Whether an item of a tree has the text in the name of an item or of a column below the
 * item. Such an item opens, so that a person sees the name with the text. An item with
 * the text only in its own name stays closed, because it can have very many columns.
 */
export function hasFoundBelow(metaFields: MetaFields, node: DataTypeNode, kind: Kind, finds: Finds): boolean {
  if (node.child !== undefined) {
    return node.child.some((child) => nodeColumns(metaFields, child, kind).length > 0 && (finds(labelOf(child, child.id)) || hasFoundBelow(metaFields, child, kind, finds)))
  }
  const label = labelOf(node, node.id)
  return nodeColumns(metaFields, node, kind).some((column) => column.kind === "meta" && findsMetaField(label, column.key, finds))
}
