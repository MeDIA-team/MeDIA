import type { ReactNode } from "react"
import { Link } from "react-router"

import type { View } from "~/search/conditions"
import { PAGE_SIZES, hrefOf, withTable, type UrlState } from "~/search/state"

import { formatCount } from "./counts"
import { STALE } from "./stale"

function PageLink({ to, children }: { to: string | null, children: ReactNode }) {
  // A link that leads nowhere stays in its place, so that the other links do not move.
  if (to === null) return <span className="px-1.5 text-gray-300" aria-disabled="true">{children}</span>
  return <Link to={to} className="rounded px-1.5 text-view hover:underline">{children}</Link>
}

/**
 * The pages of the table of a view: the number of rows of a page, the rows of the
 * current page among all rows, and the links to the other pages.
 *
 * @param page The page of the rows, which is the last page if the state has a page after the last page.
 * @param total The number of all rows of the table.
 */
export function Pager({ view, state, page, lastPage, total }: { view: View, state: UrlState, page: number, lastPage: number, total: number }) {
  const { pageSize } = state[view]
  const pageHref = (target: number): string => hrefOf(view, withTable(state, view, { page: target }))
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1
  const last = Math.min(page * pageSize, total)
  return (
    <div className={`flex flex-none flex-wrap items-center gap-x-4 gap-y-1 border-t border-gray-100 px-3 py-2 text-xs text-gray-500 ${STALE}`}>
      <p className="flex items-center gap-1">
        <span>Rows per page:</span>
        {PAGE_SIZES.map((size) => (size === pageSize
          ? <b key={size} className="px-1 font-semibold text-gray-900" aria-current="true">{size}</b>
          // Another number of rows moves every row to another page, so the table starts at the first page.
          : <Link key={size} to={hrefOf(view, withTable(state, view, { pageSize: size, page: 1 }))} className="px-1 text-view hover:underline">{size}</Link>))}
      </p>
      <p className="ml-auto tabular-nums">{`${formatCount(first)}–${formatCount(last)} of ${formatCount(total)}`}</p>
      <nav className="flex items-center tabular-nums" aria-label="Pages">
        <PageLink to={page > 1 ? pageHref(1) : null}>First</PageLink>
        <PageLink to={page > 1 ? pageHref(page - 1) : null}>Previous</PageLink>
        <span className="px-1.5 text-gray-900">{`Page ${formatCount(page)} of ${formatCount(lastPage)}`}</span>
        <PageLink to={page < lastPage ? pageHref(page + 1) : null}>Next</PageLink>
        <PageLink to={page < lastPage ? pageHref(lastPage) : null}>Last</PageLink>
      </nav>
    </div>
  )
}
