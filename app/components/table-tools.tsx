import { Link } from "react-router"

import type { Config } from "~/data-files/config"
import { columnToken } from "~/search/columns"
import type { Column, SortKey, View } from "~/search/conditions"
import { PAGE_SIZES, hrefOf, withTable, type UrlState } from "~/search/state"

import { MATCHING_SAMPLES, MATCHING_SAMPLES_LABEL, columnLabel } from "./data-table"
import { Icon } from "./icon"
import { pressWithSpace } from "./keys"
import { CHOOSER_SIDE, Chooser, menuItemClass } from "./menu"
import { Pager } from "./pager"

/** The name of the default order in the list of the sort orders. */
export const DEFAULT_ORDER = "Default"

function sortName(config: Config, by: SortKey): string {
  return by.kind === "matchingSamples" ? MATCHING_SAMPLES_LABEL : columnLabel(config, by).title
}

/**
 * The sort order of the table of a view: the column of the order, and the direction.
 *
 * The list has the default order, the number of matching samples in the Patients view,
 * and each column of the table. A column from the list sorts in ascending order, and the
 * table starts at the first page.
 *
 * The control of the direction shares the line of the list, because a direction has no
 * meaning without a column. Its icon shows the direction of the table now, and not the
 * direction after a press. The default order has one direction, so a person cannot
 * press the control then.
 *
 * @param columns The columns of the table.
 */
export function SortChooser({ view, config, state, columns }: { view: View, config: Config, state: UrlState, columns: readonly Column[] }) {
  const { sort } = state[view]
  const sorted = (next: UrlState[View]["sort"]): string => hrefOf(view, withTable(state, view, { sort: next, page: 1 }))
  const keys: SortKey[] = [...(view === "patients" ? [MATCHING_SAMPLES] : []), ...columns]
  const turn = sort?.descending === true ? "Sort ascending" : "Sort descending"
  const icon = <Icon name={sort?.descending === true ? "arrow-down-wide-narrow" : "arrow-up-narrow-wide"} />
  const direction = sort === null
    ? <span role="link" aria-disabled="true" aria-label={turn} className={`${CHOOSER_SIDE} cursor-not-allowed text-gray-400`}>{icon}</span>
    : <Link to={sorted({ by: sort.by, descending: !sort.descending })} aria-label={turn} title={turn} onKeyDown={pressWithSpace} className={`${CHOOSER_SIDE} hover:bg-view-tint active:bg-view-line`}>{icon}</Link>
  return (
    <Chooser label="Sort by" value={sort === null ? DEFAULT_ORDER : sortName(config, sort.by)} beside={direction}>
      <Link to={sorted(null)} aria-current={sort === null ? "true" : undefined} onKeyDown={pressWithSpace} className={menuItemClass(sort === null)}>{DEFAULT_ORDER}</Link>
      {keys.map((by) => {
        const selected = sort !== null && columnToken(sort.by) === columnToken(by)
        return <Link key={columnToken(by)} to={sorted({ by, descending: false })} aria-current={selected ? "true" : undefined} onKeyDown={pressWithSpace} className={menuItemClass(selected)}>{sortName(config, by)}</Link>
      })}
    </Chooser>
  )
}

/** The number of rows of a page. Another number moves every row to another page, so the table starts at the first page. */
export function PageSizeChooser({ view, state }: { view: View, state: UrlState }) {
  const { pageSize } = state[view]
  return (
    <Chooser label="Rows per page" value={String(pageSize)}>
      {PAGE_SIZES.map((size) => (
        <Link key={size} to={hrefOf(view, withTable(state, view, { pageSize: size, page: 1 }))} aria-current={size === pageSize ? "true" : undefined} onKeyDown={pressWithSpace} className={`text-right tabular-nums ${menuItemClass(size === pageSize)}`}>{size}</Link>
      ))}
    </Chooser>
  )
}

/**
 * The line above the table of a view with everything that decides which rows the table
 * shows and in which order: the sort order, the number of rows of a page, and the pager.
 * The line below the table has only the pager (`TableFoot`), because the sort order and
 * the number of rows return a person to the first page.
 *
 * @param columns The columns of the table.
 * @param page The page of the rows.
 * @param total The number of all rows of the table.
 */
export function TableTools({ view, config, state, columns, page, lastPage, total }: { view: View, config: Config, state: UrlState, columns: readonly Column[], page: number, lastPage: number, total: number }) {
  return (
    <div className="flex flex-none flex-wrap items-center justify-end gap-x-6 gap-y-2 border-b border-gray-100 px-3 py-2 text-fs-small">
      <SortChooser view={view} config={config} state={state} columns={columns} />
      <PageSizeChooser view={view} state={state} />
      <Pager view={view} state={state} place="above" page={page} lastPage={lastPage} total={total} />
    </div>
  )
}

/** The line below the table of a view, with the pager. */
export function TableFoot({ view, state, page, lastPage, total }: { view: View, state: UrlState, page: number, lastPage: number, total: number }) {
  return (
    <div className="flex flex-none justify-end border-t border-gray-100 px-3 py-2 text-fs-small">
      <Pager view={view} state={state} place="below" page={page} lastPage={lastPage} total={total} />
    </div>
  )
}
