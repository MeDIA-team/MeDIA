import { useState, type ReactNode } from "react"

import type { Config, DataTypeNode } from "~/data-files/config"
import { allColumns, checkState, columnFields, columnToken, defaultColumns, nodeColumns, pressed, shownCount, tokensOf, type MetaFields } from "~/search/columns"
import type { Column, View } from "~/search/conditions"

import { CheckButton } from "./check-button"
import { EMPTY_TEXT, labelOf } from "./labels"
import { Pane, PaneSection } from "./pane"

/** The name of the data availability columns, for a config file with an empty name. */
const DATA_AVAILABILITY = "Data availability"

const META_FIELDS = "Meta fields"

interface Tree {
  metaFields: MetaFields
  /** The name of the data availability columns. */
  availability: string
  /** Every column that the data have, in the order of the columns of a table. */
  all: readonly Column[]
  /** The columns of the table of the view. */
  chosen: readonly Column[]
  onChoose: (columns: Column[]) => void
}

/**
 * An item of a tree with items below: a group of data types, or a data type with meta fields.
 *
 * The checkbox of the item shows or removes every column below the item. The name of the
 * item opens and closes the item, so that a press on the name never changes the columns.
 *
 * An item with only a part of its columns in the table is open at first, so that a person
 * sees which columns the checkbox stands for. Every other item is closed at first, so
 * that the tree of a config file with many data types is short.
 *
 * @param name The name of the checkbox for a reader who does not see the page. The two trees have a checkbox for the same group.
 */
function Parent({ label, name, columns, tree, children }: { label: string, name: string, columns: readonly Column[], tree: Tree, children: ReactNode }) {
  const state = checkState(tree.chosen, columns)
  const [open, setOpen] = useState(state === "mixed")
  return (
    <li>
      <div className="flex items-center gap-1.5">
        <CheckButton
          state={state}
          label={name}
          onPress={() => {
            tree.onChoose(pressed(tree.all, tree.chosen, columns))
          }}
        />
        <button
          type="button"
          aria-expanded={open}
          title={label}
          onClick={() => {
            setOpen(!open)
          }}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1 py-px text-left"
        >
          <span aria-hidden="true" className="w-2.5 flex-none text-[9px] text-gray-400">{open ? "▼" : "▶"}</span>
          <span className="min-w-0 truncate">{label}</span>
        </button>
        <span className={`flex-none text-xs tabular-nums ${state === "off" ? "text-gray-300" : "text-gray-500"}`}>{`${String(shownCount(tree.chosen, columns))} of ${String(columns.length)}`}</span>
      </div>
      {open && <ul className="pl-[19px]">{children}</ul>}
    </li>
  )
}

/**
 * The checkbox of one column.
 *
 * @param name The name of the checkbox for a reader who does not see the page. The meta fields of two data types can have the same text.
 */
function Leaf({ column, text, name, tree }: { column: Column, text: string, name: string, tree: Tree }) {
  return (
    <li className="flex">
      <CheckButton
        state={checkState(tree.chosen, [column])}
        label={name}
        title={text}
        onPress={() => {
          tree.onChoose(pressed(tree.all, tree.chosen, [column]))
        }}
      >
        {text}
      </CheckButton>
    </li>
  )
}

/** The tree of the data availability columns: the groups, and one checkbox for each data type. */
function AvailabilityNodes({ nodes, tree }: { nodes: readonly DataTypeNode[], tree: Tree }) {
  return nodes.map((node) => {
    const label = labelOf(node, node.id)
    if (node.child === undefined) return <Leaf key={node.id} column={{ kind: "availability", dataType: node.id }} text={label} name={`${label}: ${tree.availability}`} tree={tree} />
    const columns = nodeColumns(tree.metaFields, node, "availability")
    // A group without a data type has no column, so the tree does not show the group.
    if (columns.length === 0) return null
    return (
      <Parent key={node.id} label={label} name={`${tree.availability} of ${label}`} columns={columns} tree={tree}>
        <AvailabilityNodes nodes={node.child} tree={tree} />
      </Parent>
    )
  })
}

/** The tree of the columns of the meta fields: the groups, the data types, and one checkbox for each meta field. */
function MetaNodes({ nodes, tree }: { nodes: readonly DataTypeNode[], tree: Tree }) {
  return nodes.map((node) => {
    const columns = nodeColumns(tree.metaFields, node, "meta")
    // An item without a meta field has no column, so the tree does not show the item.
    if (columns.length === 0) return null
    const label = labelOf(node, node.id)
    return (
      <Parent key={node.id} label={label} name={`${META_FIELDS} of ${label}`} columns={columns} tree={tree}>
        {node.child === undefined
          ? columns.map((column) => {
              const text = column.kind === "meta" && column.key !== "" ? column.key : EMPTY_TEXT
              return <Leaf key={columnToken(column)} column={column} text={text} name={`${label}: ${text}`} tree={tree} />
            })
          : <MetaNodes nodes={node.child} tree={tree} />}
      </Parent>
    )
  })
}

/**
 * The Columns pane of a view: one checkbox for each column that the data have.
 *
 * The fields are in the order of the config file. The columns of the data types are in
 * two trees of the data types: one tree for the data availability, and one tree for the
 * meta fields. With one tree for the two kinds, the checkbox of a group would show the
 * meta fields of every data type together with the data availability.
 *
 * The pane has no columns of its own. A change gives the new columns to `onChoose`.
 *
 * @param chosen The columns of the table of the view.
 * @param refused Whether the browser did not store the last change.
 */
export function ColumnsPane({ view, config, metaFields, chosen, refused, onChoose }: {
  view: View
  config: Config
  metaFields: MetaFields
  chosen: readonly Column[]
  refused: boolean
  onChoose: (columns: Column[]) => void
}) {
  const { dataAvailabilityLabel } = config.selector
  const tree: Tree = {
    metaFields,
    availability: dataAvailabilityLabel === "" ? DATA_AVAILABILITY : dataAvailabilityLabel,
    all: allColumns(config, metaFields),
    chosen,
    onChoose,
  }
  return (
    <Pane title="Columns">
      {refused && <p role="alert" className="border-b border-gray-100 px-3 py-2 text-xs text-red-700">The browser did not store the columns, so the columns did not change.</p>}
      <PaneSection label="Fields">
        <ul>
          {columnFields(config).map((field) => {
            const label = labelOf(field, field.id)
            return <Leaf key={field.id} column={{ kind: "field", field: field.id }} text={label} name={label} tree={tree} />
          })}
        </ul>
      </PaneSection>
      {tree.all.some((column) => column.kind === "availability") && (
        <PaneSection label={tree.availability}>
          <ul>
            <AvailabilityNodes nodes={config.selector.dataType} tree={tree} />
          </ul>
        </PaneSection>
      )}
      {tree.all.some((column) => column.kind === "meta") && (
        <PaneSection label={META_FIELDS}>
          <ul>
            <MetaNodes nodes={config.selector.dataType} tree={tree} />
          </ul>
        </PaneSection>
      )}
      {/* The columns of a person who chose no columns have nothing to return to. */}
      {tokensOf(config, view, chosen) !== null && (
        <p className="px-3 py-2">
          <button
            type="button"
            onClick={() => {
              onChoose(defaultColumns(config, view))
            }}
            className="cursor-pointer text-xs text-view hover:underline"
          >
            Reset the columns
          </button>
        </p>
      )}
    </Pane>
  )
}
