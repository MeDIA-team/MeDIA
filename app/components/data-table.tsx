import { useLayoutEffect, useRef, type ReactNode } from "react"
import { Link } from "react-router"

import type { Config, FieldType } from "~/data-files/config"
import { columnToken } from "~/search/columns"
import type { Column, SortKey, View } from "~/search/conditions"
import type { Cell } from "~/search/rows.server"
import { selectionState } from "~/search/selection"
import { hrefOf, nextSort, withTable, type UrlState } from "~/search/state"
import type { ViewResult } from "~/search/view.server"

import { CheckButton } from "./check-button"
import { EMPTY_TEXT, dataTypeLabel, fieldLabel } from "./labels"
import { STALE } from "./stale"

/** The largest number of values that a cell shows without a step of the reader. */
export const SHOWN_VALUES = 3

const MATCHING_SAMPLES: SortKey = { kind: "matchingSamples" }

/** The header of a column, and the longer text that tells the kind of the column. */
export function columnLabel(config: Config, column: Column): { label: string, title: string } {
  if (column.kind === "field") {
    const label = fieldLabel(config, column.field)
    return { label, title: label }
  }
  const dataType = dataTypeLabel(config, column.dataType)
  if (column.kind === "availability") return { label: dataType, title: `${dataType}: ${config.selector.dataAvailabilityLabel}` }
  const label = `${dataType}: ${column.key}`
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

/** One text of a cell. A long text ends with an ellipsis, and the whole text is the title. */
function Text({ value }: { value: string }) {
  if (value === "") return <div className="text-gray-400">{EMPTY_TEXT}</div>
  return <div className="max-w-72 truncate" title={value}>{value}</div>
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
        <details>
          <summary className="cursor-pointer text-view">{`${rest.length} more`}</summary>
          {rest.map((value, index) => <Text key={index} value={value} />)}
        </details>
      )}
    </>
  )
}

/** The classes of a cell of the header. The header stays at the top of the table while the rows scroll. */
const HEADER_CELL = "sticky top-0 z-10 border-b border-gray-300 bg-gray-50 py-1.5 align-bottom"

/**
 * The header of a column. A press on the header changes the sort order, and the table starts at the first page.
 *
 * The header of a data availability column is narrow, because a table often has the
 * column of every data type. A short label stays on one line, and a long label continues
 * on the next line.
 */
function Header({ view, state, by, title, center, children }: { view: View, state: UrlState, by: SortKey, title: string, center: boolean, children: ReactNode }) {
  const { sort } = state[view]
  const current = sort !== null && columnToken(sort.by) === columnToken(by) ? sort : null
  const to = hrefOf(view, withTable(state, view, { sort: nextSort(sort, by), page: 1 }))
  return (
    <th
      scope="col"
      aria-sort={current === null ? undefined : current.descending ? "descending" : "ascending"}
      className={`${HEADER_CELL} px-2.5 font-semibold text-gray-600 ${center ? "min-w-16 border-l border-l-gray-100 text-center font-medium" : "text-left whitespace-nowrap"}`}
    >
      <Link to={to} title={title} className={`hover:underline ${center ? "inline-block w-max max-w-26" : ""}`}>
        {children}
        {current !== null && <span className="ml-1 text-view" aria-hidden="true">{current.descending ? "▼" : "▲"}</span>}
      </Link>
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
 * The table scrolls in its place in the view, in both directions, so that the counts
 * above the table and the pages below the table stay in sight. After the table gets the
 * rows of another request, the table shows its first row.
 *
 * @param rowsOf A text that stands for the request of the rows, for example the address of the result. The text of a request for the same rows in other columns is the same.
 * @param noSelectedPatient Whether no sample matches because the condition on the selected patients is active without a selected patient.
 */
export function DataTable({ config, state, result, rowsOf, selection, noSelectedPatient = false }: { config: Config, state: UrlState, result: ViewResult, rowsOf: string, selection: RowSelection, noSelectedPatient?: boolean }) {
  const { view, columns } = result
  const scroller = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (scroller.current !== null) scroller.current.scrollTop = 0
  }, [rowsOf])
  if (view === "samples" && columns.length === 0) return <p className="px-3 py-6 text-center text-gray-500">The table has no column. Choose a column in the Columns pane.</p>
  const unit = view === "patients" ? "patient" : "sample"
  const rowIds = result.view === "patients" ? result.rows.map((row) => row.patientId) : result.rows.map((row) => row.sampleId)
  const checkCell = (id: string): ReactNode => (
    <td className="w-px border-b border-gray-100 py-1.5 pr-1 pl-2.5 align-top">
      <CheckButton
        state={selection.ids.has(id) ? "on" : "off"}
        label={`Select the ${unit} ${id}`}
        onPress={() => {
          selection.press([id])
        }}
      />
    </td>
  )
  const rowClass = (id: string): string | undefined => (selection.ids.has(id) ? "bg-view-tint" : undefined)
  const cellClass = (column: Column): string => (column.kind === "availability" ? "border-l border-l-gray-100 text-center" : "text-left")
  const idClass = (column: Column): string => (column.kind === "field" && (column.field === "patientId" || column.field === "sampleId") ? " font-mono text-[11.5px]" : "")
  const cells = (row: { cells: Cell[] }): ReactNode => columns.map((column, index) => (
    <td key={columnToken(column)} className={`border-b border-gray-100 px-2.5 py-1.5 align-top ${cellClass(column)}${idClass(column)}`}>
      <CellContent cell={row.cells[index] ?? []} type={typeOf(config, column)} />
    </td>
  ))
  return (
    <div ref={scroller} className={`min-h-0 flex-auto overflow-auto ${STALE}`}>
      {/* The borders of a table with collapsed borders do not stay with a header that stays at the top. */}
      <table className="w-full border-separate border-spacing-0 text-xs">
        <thead>
          <tr>
            <th scope="col" className={`${HEADER_CELL} w-px pr-1 pl-2.5`}>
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
            {view === "patients" && <Header view={view} state={state} by={MATCHING_SAMPLES} title="The number of samples of the patient that match the conditions, of all samples of the patient" center={false}>Matching samples</Header>}
            {columns.map((column) => {
              const { label, title } = columnLabel(config, column)
              return <Header key={columnToken(column)} view={view} state={state} by={column} title={title} center={column.kind === "availability"}>{label}</Header>
            })}
          </tr>
        </thead>
        {/* The line above the pages of the table is the line below the last row. */}
        <tbody className="[&>tr:last-child>td]:border-b-0">
          {result.view === "patients"
            ? result.rows.map((row) => (
                <tr key={row.patientId} className={rowClass(row.patientId)}>
                  {checkCell(row.patientId)}
                  <td className="border-b border-gray-100 px-2.5 py-1.5 align-top whitespace-nowrap tabular-nums">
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
        <p className="px-3 py-6 text-center text-gray-500">
          {noSelectedPatient
            ? "No patient is selected, so no sample matches the condition on the selected patients. Select patients in the Patients view, or remove the condition."
            : `No ${unit} matches the conditions.`}
        </p>
      )}
    </div>
  )
}
