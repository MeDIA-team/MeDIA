import type { ReactNode } from "react"
import { Link } from "react-router"

import { dataTypeNodes, type Config, type FieldType } from "~/data-files/config"
import type { Column, SortKey, View } from "~/search/conditions"
import type { Cell } from "~/search/rows.server"
import { columnToken, hrefOf, nextSort, withTable, type UrlState } from "~/search/state"
import type { ViewResult } from "~/search/view.server"

/** The largest number of values that a cell shows without a step of the reader. */
export const SHOWN_VALUES = 3

const MATCHING_SAMPLES: SortKey = { kind: "matchingSamples" }

/** The name of a field or of a data type in the views. A name can be empty, and a header needs a text. */
function labelOf(item: { id: string, label: string } | undefined, id: string): string {
  return item === undefined || item.label === "" ? id : item.label
}

/** The header of a column, and the longer text that tells the kind of the column. */
export function columnLabel(config: Config, column: Column): { label: string, title: string } {
  if (column.kind === "field") {
    const label = labelOf(config.filter.fields.find((field) => field.id === column.field), column.field)
    return { label, title: label }
  }
  const dataType = labelOf(dataTypeNodes(config.selector.dataType).find((node) => node.id === column.dataType), column.dataType)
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
  if (value === "") return <div className="text-gray-400">(empty text)</div>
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
    if (values.length <= SHOWN_VALUES) return <span className="tabular-nums">{all}</span>
    return <span className="tabular-nums" title={all}>{`${values[0] ?? ""} – ${values.at(-1) ?? ""}`}</span>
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

/** The header of a column. A press on the header changes the sort order, and the table starts at the first page. */
function Header({ view, state, by, title, center, children }: { view: View, state: UrlState, by: SortKey, title: string, center: boolean, children: ReactNode }) {
  const { sort } = state[view]
  const current = sort !== null && columnToken(sort.by) === columnToken(by) ? sort : null
  const to = hrefOf(view, withTable(state, view, { sort: nextSort(sort, by), page: 1 }))
  return (
    <th
      scope="col"
      aria-sort={current === null ? undefined : current.descending ? "descending" : "ascending"}
      className={`border-b border-gray-300 bg-gray-50 px-2.5 py-1.5 align-bottom font-semibold text-gray-600 ${center ? "min-w-16 max-w-24 border-l border-l-gray-100 text-center font-medium whitespace-normal" : "text-left whitespace-nowrap"}`}
    >
      <Link to={to} title={title} preventScrollReset className="hover:underline">
        {children}
        {current !== null && <span className="ml-1 text-view" aria-hidden="true">{current.descending ? "▼" : "▲"}</span>}
      </Link>
    </th>
  )
}

/**
 * The table of a view: one row for each patient or for each sample of the page.
 *
 * The Patients view always has the column of the number of matching samples, which is
 * the first column. The other columns are the chosen columns.
 */
export function DataTable({ config, state, result }: { config: Config, state: UrlState, result: ViewResult }) {
  const { view, columns } = result
  const cellClass = (column: Column): string => (column.kind === "availability" ? "border-l border-l-gray-100 text-center" : "text-left")
  const idClass = (column: Column): string => (column.kind === "field" && (column.field === "patientId" || column.field === "sampleId") ? " font-mono text-[11.5px]" : "")
  const cells = (row: { cells: Cell[] }): ReactNode => columns.map((column, index) => (
    <td key={columnToken(column)} className={`border-b border-gray-100 px-2.5 py-1.5 align-top ${cellClass(column)}${idClass(column)}`}>
      <CellContent cell={row.cells[index] ?? []} type={typeOf(config, column)} />
    </td>
  ))
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            {view === "patients" && <Header view={view} state={state} by={MATCHING_SAMPLES} title="The number of samples of the patient that match the conditions, of all samples of the patient" center={false}>Matching samples</Header>}
            {columns.map((column) => {
              const { label, title } = columnLabel(config, column)
              return <Header key={columnToken(column)} view={view} state={state} by={column} title={title} center={column.kind === "availability"}>{label}</Header>
            })}
          </tr>
        </thead>
        <tbody>
          {result.view === "patients"
            ? result.rows.map((row) => (
                <tr key={row.patientId}>
                  <td className="border-b border-gray-100 px-2.5 py-1.5 align-top whitespace-nowrap tabular-nums">
                    <b className="font-semibold">{row.matchingSamples}</b>
                    {` of ${row.samples}`}
                  </td>
                  {cells(row)}
                </tr>
              ))
            : result.rows.map((row) => <tr key={row.sampleId}>{cells(row)}</tr>)}
        </tbody>
      </table>
      {result.rows.length === 0 && <p className="px-3 py-6 text-center text-gray-500">{`No ${view === "patients" ? "patient" : "sample"} matches the conditions.`}</p>}
    </div>
  )
}
