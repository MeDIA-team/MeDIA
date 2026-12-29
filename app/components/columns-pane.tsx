import { useState, type ReactNode } from "react"

import type { Config, DataTypeNode } from "~/data-files/config"
import { allColumns, checkState, columnFields, columnToken, defaultColumns, nodeColumns, pressed, shownCount, tokensOf, type MetaFields } from "~/search/columns"
import type { Column, View } from "~/search/conditions"

import { CheckButton } from "./check-button"
import { EMPTY_TEXT, labelOf } from "./labels"
import { Pane, PaneSection } from "./pane"

/** The name of a data availability column in the tree, for a config file with an empty name. */
const DATA_AVAILABILITY = "Data availability"

interface Tree {
  metaFields: MetaFields
  /** The name of the data availability column of a data type. */
  availability: string
  /** Every column that the data have, in the order of the columns of a table. */
  all: readonly Column[]
  /** The columns of the table of the view. */
  chosen: readonly Column[]
  onChoose: (columns: Column[]) => void
}

/**
 * An item of the tree with items below: a group of data types, or a data type.
 *
 * The checkbox of the item shows or removes every column below the item. A group without
 * a data type has no column, and no checkbox. The name of the item opens and closes the
 * item, so that a press on the name never changes the columns.
 *
 * An item with only a part of its columns in the table is open at first, so that a person
 * sees which columns the checkbox stands for. Every other item is closed at first, so
 * that the tree of a config file with many data types is short.
 */
function Parent({ label, columns, tree, children }: { label: string, columns: readonly Column[], tree: Tree, children: ReactNode }) {
  const state = checkState(tree.chosen, columns)
  const [open, setOpen] = useState(state === "mixed")
  return (
    <li>
      <div className="flex items-center gap-1.5">
        {columns.length > 0 && (
          <CheckButton
            state={state}
            label={`All columns of ${label}`}
            onPress={() => {
              tree.onChoose(pressed(tree.all, tree.chosen, columns))
            }}
          />
        )}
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
        {columns.length > 0 && <span className={`flex-none text-xs tabular-nums ${state === "off" ? "text-gray-300" : "text-gray-500"}`}>{`${String(shownCount(tree.chosen, columns))} of ${String(columns.length)}`}</span>}
      </div>
      {open && <ul className="pl-[19px]">{children}</ul>}
    </li>
  )
}

/**
 * The checkbox of one column.
 *
 * @param name The name of the checkbox for a reader who does not see the page. The data availability columns of two data types have the same text.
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

function Nodes({ nodes, tree }: { nodes: readonly DataTypeNode[], tree: Tree }) {
  return nodes.map((node) => {
    const label = labelOf(node, node.id)
    const columns = nodeColumns(tree.metaFields, node)
    return (
      <Parent key={node.id} label={label} columns={columns} tree={tree}>
        {node.child === undefined
          ? columns.map((column) => {
              const text = column.kind === "meta" ? (column.key === "" ? EMPTY_TEXT : column.key) : tree.availability
              return <Leaf key={columnToken(column)} column={column} text={text} name={`${label}: ${text}`} tree={tree} />
            })
          : <Nodes nodes={node.child} tree={tree} />}
      </Parent>
    )
  })
}

/**
 * The Columns pane of a view: one checkbox for each column that the data have. The fields
 * are in the order of the config file. The columns of the data types are in the tree of
 * the data types, and each data type has its data availability column and its meta fields.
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
      <PaneSection label="Data types">
        <ul>
          <Nodes nodes={config.selector.dataType} tree={tree} />
        </ul>
      </PaneSection>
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
