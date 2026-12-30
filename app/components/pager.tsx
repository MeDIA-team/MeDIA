import { Link } from "react-router"

import type { View } from "~/search/conditions"
import { hrefOf, withTable, type UrlState } from "~/search/state"

import { formatCount } from "./counts"
import { Icon } from "./icon"
import { pressWithSpace } from "./keys"
import { UNITS } from "./labels"
import { STALE } from "./stale"
import { useKeptFocus } from "./use-kept-focus"

/** The number of pages on each side of the current page that a pager links to one by one. */
const NEAREST = 3

/**
 * The pages that a pager links to, in ascending order: the first page, the last page,
 * the current page, the pages next to the current page, and then the pages at steps that
 * double (7, 15, 31, and so on) on each side.
 *
 * With the steps that double, each page is a few presses from each other page. A pager
 * with only the pages around the current page reaches the middle of a long table only
 * with many presses of the link to the next page. The number of links grows with the
 * logarithm of the number of pages.
 *
 * The pager has no mark between two pages that are not next to each other. Most pages
 * of the list are not next to each other, so the numbers already tell that pages are left out.
 */
export function pageWindow(page: number, lastPage: number): number[] {
  if (lastPage < 1) return []
  // A page after the last page is a page of the URL without rows. The last page stands for the page.
  const at = Math.min(Math.max(page, 1), lastPage)
  const pages = new Set([1, at, lastPage])
  const add = (target: number): void => {
    if (target > 1 && target < lastPage) pages.add(target)
  }
  for (let near = 1; near <= NEAREST; near += 1) {
    add(at - near)
    add(at + near)
  }
  for (let step = 2 * NEAREST + 1; step < lastPage; step = step * 2 + 1) {
    add(at - step)
    add(at + step)
  }
  return [...pages].sort((a, b) => a - b)
}

/** The classes of the box of a link of a pager. A number has a box, because the number alone is a small place for a press. */
const CELL = "inline-flex h-7 min-w-7 items-center justify-center rounded px-1.5 transition-colors duration-150"
const STEP = `${CELL} border border-view bg-white text-view hover:bg-view-tint active:bg-view-line`
const HERE = `${CELL} border border-view bg-view font-semibold text-white`

/**
 * The rows of the current page among all rows, and the links to the other pages of the
 * table of a view.
 *
 * A view has a pager above the table and a pager below the table. A person who reads the
 * last row of a page finds the next page below the table.
 *
 * The links to the page before and to the page after are arrows, because a word in a
 * line of numbers looks like another page. A table of one page has no link, and the line
 * keeps its height, so that the table does not move after a change of the conditions.
 *
 * The first page has no link to a page before, and the last page has no link to a page
 * after. After a press on such a link removes the link, the number of the current page
 * gets the focus.
 *
 * @param place Whether the pager is above the table or below the table. The two lists of links have different names for a reader who does not see the page.
 * @param page The page of the rows, which is the last page if the state has a page after the last page.
 * @param total The number of all rows of the table.
 */
export function Pager({ view, state, place, page, lastPage, total }: { view: View, state: UrlState, place: "above" | "below", page: number, lastPage: number, total: number }) {
  const { pageSize } = state[view]
  const pageHref = (target: number): string => hrefOf(view, withTable(state, view, { page: target }))
  const first = (page - 1) * pageSize + 1
  const last = Math.min(page * pageSize, total)
  const pager = useKeptFocus<HTMLDivElement>((part) => part.querySelector<HTMLElement>("[aria-current=page]"))
  return (
    <div ref={pager} data-pager={place} className={`flex min-h-7 flex-wrap items-center gap-2 ${STALE}`}>
      <p className="text-gray-500 tabular-nums">
        {total === 0 ? `0 ${UNITS[view][1]}` : `${formatCount(first)}–${formatCount(last)} / ${formatCount(total)}`}
      </p>
      {lastPage > 1 && (
        <nav className="flex flex-wrap items-center gap-1 tabular-nums" aria-label={`Pages ${place} the table`}>
          {page > 1 && (
            <Link to={pageHref(page - 1)} aria-label="Previous page" title="Previous page" onKeyDown={pressWithSpace} className={STEP}>
              <Icon name="chevron-left" />
            </Link>
          )}
          {pageWindow(page, lastPage).map((target) => (
            // The current page is also a link, so that the focus stays on the link after a press.
            <Link key={target} to={pageHref(target)} aria-current={target === page ? "page" : undefined} onKeyDown={pressWithSpace} className={target === page ? HERE : STEP}>{formatCount(target)}</Link>
          ))}
          {page < lastPage && (
            <Link to={pageHref(page + 1)} aria-label="Next page" title="Next page" onKeyDown={pressWithSpace} className={STEP}>
              <Icon name="chevron-right" />
            </Link>
          )}
        </nav>
      )}
    </div>
  )
}
