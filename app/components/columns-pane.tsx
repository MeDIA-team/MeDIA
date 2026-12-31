import { useState, type ReactNode } from "react"

import type { Config, DataTypeNode } from "~/data-files/config"
import { allColumns, checkState, columnFields, columnToken, defaultColumns, nodeColumns, pressed, shownCount, tokensOf, type MetaFields } from "~/search/columns"
import type { Column, View } from "~/search/conditions"

import { Button } from "./button"
import { CheckButton } from "./check-button"
import { FIRST_LINE } from "./check-mark"
import { formatCount } from "./counts"
import { AVAILABLE, AVAILABLE_MARK, NOT_AVAILABLE, NOT_AVAILABLE_MARK } from "./data-table"
import { FindInput } from "./find-input"
import { findsText, foundColumns, hasFoundBelow, type Finds } from "./found-columns"
import { EMPTY_TEXT, availabilityLabel, labelOf } from "./labels"
import { Pane, PaneSection } from "./pane"
import { Problem } from "./problem"
import { TreeMark } from "./tree-mark"
import { TreeItems, useTreeButtons, useTreeOpen } from "./tree-open"

const META_FIELDS = "Meta fields"

/** The text that tells why the columns did not change, and what a person does next. */
const COLUMNS_REFUSED_TEXT = "The browser did not store the columns, so the columns did not change. Allow this site to store data in the browser, or choose fewer columns."

/** The classes of the place of the mark of an item of a tree, at the start of a line. The mark is at the height of the first line of the name of the item. */
const MARK_PLACE = `${FIRST_LINE} w-4 justify-center`

interface Tree {
  metaFields: MetaFields
  /** The name of the data availability columns. */
  availability: string
  /** Every column that the data have, in the order of the columns of a table. */
  all: readonly Column[]
  /** The columns of the table of the view. */
  chosen: readonly Column[]
  /** The text that a person entered to find a column, or the empty text. */
  text: string
  /** Finds the text in a name, or `null` without a text. */
  finds: Finds | null
  onChoose: (columns: Column[]) => void
}

/**
 * An item of a tree with items below: a group of data types, or a data type with meta fields.
 *
 * The checkbox of the item shows or removes every column below the item. The mark and
 * the name of the item open and close the item, so that a press on the name never changes
 * the columns. The mark is the first part of the line, as in the tree of the Conditions pane.
 *
 * An item with only a part of its columns in the table is open at first, so that a person
 * sees which columns the checkbox stands for. Every other item is closed at first, so
 * that the tree of a config file with many data types is short.
 *
 * A long name continues on the next line. The pane does not cut the name, because the
 * names of two data types often differ only at the end.
 *
 * The count of an item has a darker text while the table has a column of the item, so
 * that a person finds the items with columns in a long tree.
 *
 * While a person finds a column, the item stands only for its columns in the list: the
 * count counts these columns, and the checkbox changes these columns. A press then never
 * changes a column that the person does not see. The item opens for a text below the
 * item, and a person can still open and close the item. An item without a column in the
 * list is hidden and stays in the page, and so do the items below an item that was open
 * before the text, so that every item is open or closed as before after the person
 * removes the text.
 *
 * @param node The item of the config file.
 * @param kind The tree of the item.
 * @param keeps Whether an item above the item has the text in its name. Every column below then stays in the list.
 * @param name The name of the checkbox for a reader who does not see the page. The two trees have a checkbox for the same group.
 */
function Parent({ node, kind, keeps, name, tree, children }: { node: DataTypeNode, kind: "availability" | "meta", keeps: boolean, name: string, tree: Tree, children: ReactNode }) {
  const { text, finds } = tree
  const label = labelOf(node, node.id)
  const columns = foundColumns(tree.metaFields, node, kind, keeps ? null : finds)
  const state = checkState(tree.chosen, columns)
  const [openBefore, setOpenBefore] = useTreeOpen(checkState(tree.chosen, nodeColumns(tree.metaFields, node, kind)) === "mixed")
  // The last press on the item while the list had only the columns of a text. Another text opens and closes the items again.
  const [turned, setTurned] = useState<{ text: string, open: boolean } | null>(null)
  const open = finds === null ? openBefore : turned?.text === text ? turned.open : hasFoundBelow(tree.metaFields, node, kind, finds)
  const toggle = (): void => {
    if (finds === null) setOpenBefore(!open)
    else setTurned({ text, open: !open })
  }
  return (
    <li hidden={columns.length === 0}>
      <div className="flex items-start gap-1.5 py-px">
        <button type="button" aria-expanded={open} aria-label={label} onClick={toggle} className={`${MARK_PLACE} cursor-pointer rounded-sm transition-colors duration-150 hover:bg-view-tint active:bg-view-line`}>
          <TreeMark open={open} />
        </button>
        <span className={FIRST_LINE}>
          <CheckButton
            state={state}
            label={name}
            onPress={() => {
              tree.onChoose(pressed(tree.all, tree.chosen, columns))
            }}
          />
        </span>
        {/* The button with the mark opens and closes the item for a reader who does not see the page. */}
        <span onClick={toggle} className="min-w-0 flex-1 cursor-pointer rounded-sm [overflow-wrap:anywhere] transition-colors duration-150 hover:bg-view-tint active:bg-view-line">{label}</span>
        <span className={`flex-none text-fs-tiny leading-5 tabular-nums ${state === "off" ? "text-gray-500" : "font-semibold text-gray-800"}`}>{`${String(shownCount(tree.chosen, columns))} of ${String(columns.length)}`}</span>
      </div>
      {(open || openBefore) && <ul hidden={!open} className="pl-5.5">{children}</ul>}
    </li>
  )
}

/**
 * The checkbox of one column.
 *
 * @param name The name of the checkbox for a reader who does not see the page. The meta fields of two data types can have the same text.
 * @param inTree Whether the checkbox is in a tree. The line then starts with the empty place of a mark, so that the checkbox is below the checkboxes of the items with a mark.
 */
function Leaf({ column, text, name, tree, inTree = false }: { column: Column, text: string, name: string, tree: Tree, inTree?: boolean }) {
  return (
    <li className="flex items-start gap-1.5">
      {inTree && <span className={MARK_PLACE} />}
      <CheckButton
        state={checkState(tree.chosen, [column])}
        label={name}
        onPress={() => {
          tree.onChoose(pressed(tree.all, tree.chosen, [column]))
        }}
      >
        {text}
      </CheckButton>
    </li>
  )
}

/**
 * The tree of the data availability columns: the groups, and one checkbox for each data type.
 *
 * @param keeps Whether an item above the nodes has the text that a person entered in its name.
 */
function AvailabilityNodes({ nodes, keeps = false, tree }: { nodes: readonly DataTypeNode[], keeps?: boolean, tree: Tree }) {
  return nodes.map((node) => {
    const label = labelOf(node, node.id)
    const found = keeps || tree.finds?.(label) === true
    if (node.child === undefined) return tree.finds !== null && !found ? null : <Leaf key={node.id} column={{ kind: "availability", dataType: node.id }} text={label} name={`${label}: ${tree.availability}`} tree={tree} inTree />
    // A group without a data type has no column, so the tree does not show the group.
    if (nodeColumns(tree.metaFields, node, "availability").length === 0) return null
    return (
      <Parent key={node.id} node={node} kind="availability" keeps={keeps} name={`${tree.availability} of ${label}`} tree={tree}>
        <AvailabilityNodes nodes={node.child} keeps={found} tree={tree} />
      </Parent>
    )
  })
}

/**
 * The tree of the columns of the meta fields: the groups, the data types, and one checkbox for each meta field.
 *
 * @param keeps Whether an item above the nodes has the text that a person entered in its name.
 */
function MetaNodes({ nodes, keeps = false, tree }: { nodes: readonly DataTypeNode[], keeps?: boolean, tree: Tree }) {
  return nodes.map((node) => {
    // An item without a meta field has no column, so the tree does not show the item.
    if (nodeColumns(tree.metaFields, node, "meta").length === 0) return null
    const label = labelOf(node, node.id)
    return (
      <Parent key={node.id} node={node} kind="meta" keeps={keeps} name={`${META_FIELDS} of ${label}`} tree={tree}>
        {node.child === undefined
          ? foundColumns(tree.metaFields, node, "meta", keeps ? null : tree.finds).map((column) => {
              const text = column.kind === "meta" && column.key !== "" ? column.key : EMPTY_TEXT
              return <Leaf key={columnToken(column)} column={column} text={text} name={`${label}: ${text}`} tree={tree} inTree />
            })
          : <MetaNodes nodes={node.child} keeps={keeps || tree.finds?.(label) === true} tree={tree} />}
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
 * Each tree with an item that a person opens has the buttons that open and close every
 * item of the tree, in the line of the name of the tree.
 *
 * Data can have hundreds of columns, so the pane has an input that finds a column by its
 * name. The input stays in sight while the columns scroll. With a text, the pane has only
 * the columns with the text in their names, or in the names of the items above them. The
 * items open for the text, so the trees then have no buttons that open and close every item.
 *
 * The first text of the pane tells what the columns decide: the table and the TSV file
 * of the view. In the Patients view, the text also tells that a row has the values of
 * every sample of the patient, because the conditions do not limit these values. The
 * tree of the data availability tells the two marks of a data availability column.
 *
 * @param id The id of the pane, for a control that moves the focus to the pane.
 * @param chosen The columns of the table of the view.
 * @param refused Whether the browser did not store the last change.
 */
export function ColumnsPane({ id, view, config, metaFields, chosen, refused, onChoose }: {
  id?: string
  view: View
  config: Config
  metaFields: MetaFields
  chosen: readonly Column[]
  refused: boolean
  onChoose: (columns: Column[]) => void
}) {
  const [typed, setTyped] = useState("")
  const text = typed.trim()
  const finds = text === "" ? null : findsText(text)
  const tree: Tree = {
    metaFields,
    availability: availabilityLabel(config),
    all: allColumns(config, metaFields),
    chosen,
    text,
    finds,
    onChoose,
  }
  const fields = columnFields(config).filter((field) => finds === null || finds(labelOf(field, field.id)))
  const found = (kind: "availability" | "meta"): number => config.selector.dataType.reduce((count, node) => count + foundColumns(metaFields, node, kind, finds).length, 0)
  const [availabilityFound, metaFound] = [found("availability"), found("meta")]
  const listed = fields.length + availabilityFound + metaFound
  const availabilityTree = useTreeButtons(tree.availability)
  const metaTree = useTreeButtons(META_FIELDS)
  // A group without a data type has no column, and the tree does not show the group.
  const hasAvailabilityGroup = config.selector.dataType.some((node) => node.child !== undefined && nodeColumns(metaFields, node, "availability").length > 0)
  return (
    <Pane
      id={id}
      title="Columns"
      icon="columns"
      note={`${String(chosen.length)} of ${String(tree.all.length)}`}
      top={(
        <div className="flex-none border-b border-gray-200 bg-gray-50 px-3 py-2.5">
          <FindInput label="Find a column" placeholder="Find a column…" value={typed} onChange={setTyped} />
          {/* The text is in the page also while it is empty, because a reader may not hear a status that enters the page together with its text. */}
          <p role="status" className="mt-1 text-fs-tiny text-gray-500 empty:mt-0">
            {finds === null ? "" : listed === 0 ? `No column has "${text}" in its name.` : `The list shows ${formatCount(listed)} of ${formatCount(tree.all.length)} columns.`}
          </p>
        </div>
      )}
    >
      <p className="border-b border-gray-100 px-3 py-2 text-fs-tiny text-gray-500">
        The table and the TSV file have these columns.
        {view === "patients" && " A row has the values of all samples of the patient, not only of the matching samples."}
      </p>
      {refused && <div className="border-b border-gray-100 px-3 py-2"><Problem>{COLUMNS_REFUSED_TEXT}</Problem></div>}
      <PaneSection label="Fields" hidden={fields.length === 0}>
        <ul>
          {fields.map((field) => {
            const label = labelOf(field, field.id)
            return <Leaf key={field.id} column={{ kind: "field", field: field.id }} text={label} name={label} tree={tree} />
          })}
        </ul>
      </PaneSection>
      {tree.all.some((column) => column.kind === "availability") && (
        <PaneSection label={tree.availability} action={hasAvailabilityGroup && finds === null ? availabilityTree.buttons : undefined} hidden={availabilityFound === 0}>
          <p className="mb-1 flex flex-wrap items-center gap-x-3 text-fs-tiny text-gray-500">
            <span className="inline-flex items-center gap-1">
              <span aria-hidden="true" className={AVAILABLE_MARK} />
              {AVAILABLE}
            </span>
            <span className="inline-flex items-center gap-1">
              <span aria-hidden="true" className={NOT_AVAILABLE_MARK} />
              {NOT_AVAILABLE}
            </span>
          </p>
          <ul>
            <TreeItems command={availabilityTree.command}>
              <AvailabilityNodes nodes={config.selector.dataType} tree={tree} />
            </TreeItems>
          </ul>
        </PaneSection>
      )}
      {tree.all.some((column) => column.kind === "meta") && (
        <PaneSection label={META_FIELDS} action={finds === null ? metaTree.buttons : undefined} hidden={metaFound === 0}>
          <ul>
            <TreeItems command={metaTree.command}>
              <MetaNodes nodes={config.selector.dataType} tree={tree} />
            </TreeItems>
          </ul>
        </PaneSection>
      )}
      {/* The columns of a person who chose no columns have nothing to return to. */}
      {tokensOf(config, view, chosen) !== null && (
        <p className="px-3 py-2">
          <Button
            size="xs"
            icon="rotate-ccw"
            onPress={() => {
              onChoose(defaultColumns(config, view))
            }}
          >
            Reset the columns
          </Button>
        </p>
      )}
    </Pane>
  )
}
