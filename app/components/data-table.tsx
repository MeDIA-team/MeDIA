import { useLayoutEffect, useRef, type ReactNode } from "react"

import type { Config, FieldType } from "~/data-files/config"
import { columnToken } from "~/search/columns"
import type { Column, Sort, SortKey } from "~/search/conditions"
import type { Cell } from "~/search/rows.server"
import { selectionState } from "~/search/selection"
import type { UrlState } from "~/search/state"
import type { ViewResult } from "~/search/view.server"

import { MORE } from "./button"
import { CheckButton } from "./check-button"
import { CopyValue } from "./copy-value"
import { Icon } from "./icon"
import { EMPTY_TEXT, availabilityLabel, dataTypeLabel, fieldLabel, valueText } from "./labels"
import { STALE } from "./stale"
import { SHADE, useScrollReach } from "./use-scroll-reach"

/** The largest number of values that a cell shows without a step of the reader. */
const SHOWN_VALUES = 3

/** The sort key of the number of matching samples of a patient. */
export const MATCHING_SAMPLES: SortKey = { kind: "matchingSamples" }

/**
 * The header of the column of the number of matching samples, which is also the name of
 * the column in the list of the sort orders. The header is one short word, so that the
 * column is not much wider than its numbers. The longer text of the header tells what
 * the numbers count.
 */
export const MATCHING_SAMPLES_LABEL = "Samples"

/** The header of a column, and the longer text that tells the kind of the column. */
export function columnLabel(config: Config, column: Column): { label: string, title: string } {
  if (column.kind === "field") {
    const label = fieldLabel(config, column.field)
    return { label, title: label }
  }
  const dataType = dataTypeLabel(config, column.dataType)
  if (column.kind === "availability") return { label: dataType, title: `${dataType}: ${availabilityLabel(config)}` }
  const label = `${dataType}: ${valueText(column.key)}`
  return { label, title: label }
}

/** The type of the values of a column. The values of a meta field are text. */
function typeOf(config: Config, column: Column): FieldType {
  if (column.kind !== "field") return "string"
  return config.filter.fields.find((field) => field.id === column.field)?.type ?? "string"
}

function NoValue() {
  return <span className="text-gray-400" aria-label="No value">—</span>
}

/** One text of a cell, in a line of its own. A person presses a text that is not empty to copy the text. */
function Text({ value }: { value: string }) {
  if (value === "") return <div className="text-gray-400">{EMPTY_TEXT}</div>
  return <CopyValue value={value} />
}

/**
 * The content of a cell.
 *
 * A cell with more than `SHOWN_VALUES` values is shortened, so that a row of a patient
 * with many samples stays low. Numbers and dates have an order that a reader knows, so
 * the cell shows the smallest value and the largest value. For text, the cell shows the
 * first values, and the reader opens the other values.
 */
export function CellContent({ cell, type }: { cell: Cell, type: FieldType }) {
  if (typeof cell === "boolean") {
    return cell
      ? <span className="inline-block size-3 rounded-[3px] bg-view align-[-2px]" role="img" aria-label="Available" />
      : <span className="inline-block size-3 rounded-[3px] bg-gray-200 align-[-2px]" role="img" aria-label="Not available" />
  }
  if (cell.length === 0) return <NoValue />
  const values = cell.map(String)
  if (type !== "string") {
    // The values of a cell are in ascending order.
    const all = values.join(", ")
    if (values.length <= SHOWN_VALUES) return <span className="whitespace-nowrap tabular-nums">{all}</span>
    return <span className="whitespace-nowrap tabular-nums" title={all}>{`${values[0] ?? ""} – ${values.at(-1) ?? ""}`}</span>
  }
  const rest = values.slice(SHOWN_VALUES)
  return (
    <>
      {values.slice(0, SHOWN_VALUES).map((value, index) => <Text key={index} value={value} />)}
      {rest.length > 0 && (
        <details className="group/more">
          {/* A summary that is not a list item has no mark of the browser. */}
          <summary className={`${MORE} [&::-webkit-details-marker]:hidden`}>
            <span className="group-open/more:hidden">{`${rest.length} more`}</span>
            <span className="hidden group-open/more:inline">Show less</span>
            {/* The arrow of an open list points back to the place where the list was cut. */}
            <Icon name="chevron-right" className="transition-transform duration-150 group-open/more:-rotate-90" />
          </summary>
          {rest.map((value, index) => <Text key={index} value={value} />)}
        </details>
      )}
    </>
  )
}

/** The classes of a cell of the header. The header stays at the top of the table while the rows scroll. */
const HEADER_CELL = "sticky top-0 border-b border-gray-300 bg-gray-50 py-1.5 align-bottom"

/** The width of the column of the checkboxes, which the next column that stays needs for its place. */
const CHECK_COLUMN = "w-8 max-w-8 min-w-8"

/**
 * The classes of the cells of a column that stays at the left edge of the table while the
 * table scrolls to the right. `STAYS[0]` is the column of the checkboxes, and `STAYS[1]`
 * is the next column.
 */
const STAYS = ["left-0", "left-8"] as const

/** The shadow at the right edge of the last column that stays, while columns are out of sight behind the column. */
const STAYS_EDGE = "shadow-[6px_0_6px_-6px_rgb(0_0_0/0.3)] [clip-path:inset(0_-8px_0_0)]"

/**
 * The header of a column. The header of the column of the sort order has an arrow in the
 * direction of the order. A person changes the sort order with the list above the table,
 * and not with the header.
 *
 * The header of a data availability column is narrow, because a table often has the
 * column of every data type. A short label stays on one line, and a long label continues
 * on the next line.
 *
 * @param sort The sort order of the table.
 * @param title The longer text that tells the kind of the column.
 * @param stays The classes of a header that stays at the left edge of the table, or the empty text.
 */
function Header({ sort, by, title, center, stays = "", children }: { sort: Sort | null, by: SortKey, title: string, center: boolean, stays?: string, children: ReactNode }) {
  const current = sort !== null && columnToken(sort.by) === columnToken(by) ? sort : null
  return (
    <th
      scope="col"
      title={title}
      aria-sort={current === null ? undefined : current.descending ? "descending" : "ascending"}
      className={`${HEADER_CELL} ${stays === "" ? "z-10" : `z-20 ${stays}`} px-2.5 font-semibold text-gray-600 ${center ? "min-w-16 border-l border-l-gray-100 text-center font-medium" : "text-left whitespace-nowrap"}`}
    >
      <span className={center ? "inline-block w-max max-w-26" : undefined}>
        {children}
        {current !== null && <Icon name={current.descending ? "arrow-down" : "arrow-up"} className="ml-1 inline-block align-[-0.15em] text-view" />}
      </span>
    </th>
  )
}

/** The selected rows of a view, and the change that a checkbox of the table makes. */
export interface RowSelection {
  /** The ids of the selected rows: patient ids in the Patients view, and sample ids in the Samples view. */
  ids: ReadonlySet<string>
  /** Changes the rows of a checkbox: one row, or the rows of the page. */
  press: (rows: readonly string[]) => void
}

/**
 * The table of a view: one row for each patient or for each sample of the page.
 *
 * Each row has a checkbox that selects the row. The checkbox of the header selects the
 * rows of the page, and not the rows of the other pages.
 *
 * The Patients view always has the column of the number of matching samples, which is
 * the first column after the checkbox. The other columns are the chosen columns. Without
 * a chosen column, the Samples view has no column, and tells where to choose a column.
 *
 * The table scrolls in its place in the view, in both directions, so that the lines
 * above the table and the pages below the table stay in sight. After the table gets the
 * rows of another request, the table shows its first row.
 *
 * The column of the checkboxes stays at the left edge while the table scrolls to the
 * right, and so does the column of the number of matching samples. A person then selects
 * a row while the person reads a column at the right end of a wide table. The two columns
 * are the columns that every table of the view has, so their place does not depend on the
 * chosen columns.
 *
 * The table shows a shadow at an edge only while rows or columns are out of sight at the
 * edge: below the header, at the bottom, at the right edge, and at the right edge of the
 * columns that stay. Without the shadows, a table that ends in the middle of a column
 * looks like a table that has no more columns.
 *
 * @param rowsOf A text that stands for the request of the rows, for example the address of the result. The text of a request for the same rows in other columns is the same.
 * @param noSelectedPatient Whether no sample matches because the condition on the selected patients is active without a selected patient.
 */
export function DataTable(props: TableProps) {
  if (props.result.view === "samples" && props.result.columns.length === 0) return <p className="px-3 py-6 text-center text-gray-500">The table has no column. Choose a column in the Columns pane.</p>
  return <ScrollingTable {...props} />
}

interface TableProps {
  config: Config
  state: UrlState
  result: ViewResult
  rowsOf: string
  selection: RowSelection
  noSelectedPatient?: boolean
}

/** The table in the part that scrolls. The hook that measures the part starts with the component, so a view without a column does not have the component. */
function ScrollingTable({ config, state, result, rowsOf, selection, noSelectedPatient = false }: TableProps) {
  const { view, columns } = result
  const { sort } = state[view]
  const scroller = useRef<HTMLDivElement>(null)
  const { reach, measure } = useScrollReach(scroller)
  useLayoutEffect(() => {
    if (scroller.current !== null) scroller.current.scrollTop = 0
  }, [rowsOf])
  const unit = view === "patients" ? "patient" : "sample"
  const rowIds = result.view === "patients" ? result.rows.map((row) => row.patientId) : result.rows.map((row) => row.sampleId)
  // The last column that stays has the shadow.
  const edge = (index: number): string => (reach.left && index === (view === "patients" ? 1 : 0) ? STAYS_EDGE : "")
  // A cell that stays covers the cells behind it, so the cell has the color of its row.
  const staysCell = (id: string, index: number): string => `sticky z-1 ${STAYS[index] ?? ""} ${edge(index)} ${selection.ids.has(id) ? "bg-view-tint" : "bg-white group-hover/row:bg-gray-50"}`
  const checkCell = (id: string): ReactNode => (
    <td className={`${CHECK_COLUMN} ${staysCell(id, 0)} border-b border-gray-100 py-1.5 pr-1 pl-2.5 align-top`}>
      <CheckButton
        state={selection.ids.has(id) ? "on" : "off"}
        label={`Select the ${unit} ${id}`}
        onPress={() => {
          selection.press([id])
        }}
      />
    </td>
  )
  const rowClass = (id: string): string => `group/row transition-colors duration-150 ${selection.ids.has(id) ? "bg-view-tint" : "hover:bg-gray-50"}`
  const cellClass = (column: Column): string => (column.kind === "availability" ? "border-l border-l-gray-100 text-center" : "text-left")
  const idClass = (column: Column): string => (column.kind === "field" && (column.field === "patientId" || column.field === "sampleId") ? " font-mono text-fs-tiny" : "")
  // The icon of a text that a person copies is after the text, in the space between two columns. The cell of a text has a wider space at its right, so that the icon does not touch the next column. The last column has no next column, so its cell has the whole space.
  const copyClass = (column: Column): string => (column.kind !== "availability" && typeOf(config, column) === "string" ? " pr-4 last:pr-7" : "")
  const cells = (row: { cells: Cell[] }): ReactNode => columns.map((column, index) => (
    <td key={columnToken(column)} className={`border-b border-gray-100 px-2.5 py-1.5 align-top ${cellClass(column)}${idClass(column)}${copyClass(column)}`}>
      <CellContent cell={row.cells[index] ?? []} type={typeOf(config, column)} />
    </td>
  ))
  return (
    <div className="relative flex min-h-0 flex-auto flex-col">
      <div ref={scroller} onScroll={measure} data-table-scroller className={`min-h-0 flex-auto overflow-auto ${STALE}`}>
        {/* The borders of a table with collapsed borders do not stay with a header that stays at the top, and a cell of such a table shows no shadow. */}
        <table className="w-full border-separate border-spacing-0 text-fs-small">
          <thead>
            <tr>
              <th scope="col" className={`${HEADER_CELL} ${CHECK_COLUMN} z-20 ${STAYS[0]} ${edge(0)} pr-1 pl-2.5`}>
                {rowIds.length > 0 && (
                  <CheckButton
                    state={selectionState(selection.ids, rowIds)}
                    label={`Select the ${unit}s of this page`}
                    onPress={() => {
                      selection.press(rowIds)
                    }}
                  />
                )}
              </th>
              {view === "patients" && <Header sort={sort} by={MATCHING_SAMPLES} title="The number of samples of the patient that match the conditions, of all samples of the patient" center={false} stays={`${STAYS[1]} ${edge(1)}`}>{MATCHING_SAMPLES_LABEL}</Header>}
              {columns.map((column) => {
                const { label, title } = columnLabel(config, column)
                return <Header key={columnToken(column)} sort={sort} by={column} title={title} center={column.kind === "availability"}>{label}</Header>
              })}
            </tr>
          </thead>
          {/* The line above the pages of the table is the line below the last row. */}
          <tbody className="[&>tr:last-child>td]:border-b-0">
            {result.view === "patients"
              ? result.rows.map((row) => (
                  <tr key={row.patientId} className={rowClass(row.patientId)}>
                    {checkCell(row.patientId)}
                    <td className={`${staysCell(row.patientId, 1)} border-b border-gray-100 px-2.5 py-1.5 align-top whitespace-nowrap tabular-nums`}>
                      <b className="font-semibold">{row.matchingSamples}</b>
                      {` of ${row.samples}`}
                    </td>
                    {cells(row)}
                  </tr>
                ))
              : result.rows.map((row) => (
                  <tr key={row.sampleId} className={rowClass(row.sampleId)}>
                    {checkCell(row.sampleId)}
                    {cells(row)}
                  </tr>
                ))}
          </tbody>
        </table>
        {result.rows.length === 0 && (
          <p className="sticky left-0 px-3 py-6 text-center text-gray-500">
            {noSelectedPatient
              ? "No patient is selected, so no sample matches the condition on the selected patients. Select patients in the Patients view, or remove the condition."
              : `No ${unit} matches the conditions.`}
          </p>
        )}
      </div>
      {reach.up && <div data-shade="top" className={`${SHADE.top} left-0`} style={{ top: reach.head, right: reach.barRight }} />}
      {reach.down && <div data-shade="bottom" className={`${SHADE.bottom} left-0`} style={{ bottom: reach.barBottom, right: reach.barRight }} />}
      {reach.right && <div data-shade="right" className={`${SHADE.right} top-0`} style={{ right: reach.barRight, bottom: reach.barBottom }} />}
    </div>
  )
}
