import { useCallback, useEffect, useState, type RefObject } from "react"

/** What a part that scrolls has out of sight, and the sizes that place the shadows of the part. */
export interface ScrollReach {
  /** Whether the part has content out of sight before its left edge, after its right edge, above its top, and below its bottom. */
  left: boolean
  right: boolean
  up: boolean
  down: boolean
  /** The width of the scrollbar at the right edge, and the height of the scrollbar at the bottom, in pixels. A shadow does not cover a scrollbar. */
  barRight: number
  barBottom: number
  /** The height of the header of a table in the part, in pixels, or 0 for a part without a table. */
  head: number
  /** The width of the columns of a table in the part that always stay at the left edge (`STAYS_ALWAYS`), in pixels, or 0 for a part without such a column. */
  always: number
  /** The width of every column that can stay at the left edge, in pixels: the columns of `always`, and the column that stays after the part scrolls to it (`STAYS_AFTER`). */
  stays: number
  /** Whether the part scrolled to the column that stays after the part scrolls to it. */
  after: boolean
}

/**
 * The values of the attribute `data-stays` of the header cell of a column that stays at
 * the left edge of a part.
 *
 * - `STAYS_ALWAYS`: The column is one of the first columns, so the column never moves.
 * - `STAYS_AFTER`: The column moves with the other columns until it reaches the columns that always stay.
 */
export const STAYS_ALWAYS = "always"
export const STAYS_AFTER = "after"

const NOTHING: ScrollReach = { left: false, right: false, up: false, down: false, barRight: 0, barBottom: 0, head: 0, always: 0, stays: 0, after: false }

/** The header cells of the table in a part. */
function headersOf(part: HTMLElement): HTMLElement[] {
  return [...part.querySelectorAll<HTMLElement>("thead th")]
}

function widthOf(cells: readonly HTMLElement[]): number {
  return cells.reduce((width, cell) => width + cell.getBoundingClientRect().width, 0)
}

/**
 * The place of a column in a part before the part scrolls, in pixels from the left edge
 * of the first column. The place of a cell that stays changes with the scroll, so the
 * function adds the widths of the columns before the column.
 *
 * @param index The place of the header cell of the column among the header cells.
 * @returns `left` and `right` are the edges of the column, and `stays` is the width of the columns before the column that can cover the column.
 */
export function columnPlace(part: HTMLElement, index: number): { left: number, right: number, stays: number } {
  const headers = headersOf(part)
  const before = headers.slice(0, index)
  const left = widthOf(before)
  return { left, right: left + widthOf(headers.slice(index, index + 1)), stays: widthOf(before.filter((cell) => cell.dataset.stays !== undefined)) }
}

function reachOf(part: HTMLElement): ScrollReach {
  const head = part.querySelector("thead")
  const headers = headersOf(part)
  const always = widthOf(headers.filter((cell) => cell.dataset.stays === STAYS_ALWAYS))
  const after = headers.findIndex((cell) => cell.dataset.stays === STAYS_AFTER)
  return {
    left: part.scrollLeft > 1,
    right: part.scrollLeft < part.scrollWidth - part.clientWidth - 1,
    up: part.scrollTop > 1,
    down: part.scrollTop < part.scrollHeight - part.clientHeight - 1,
    barRight: part.offsetWidth - part.clientWidth,
    barBottom: part.offsetHeight - part.clientHeight,
    head: head === null ? 0 : head.offsetHeight,
    always,
    stays: widthOf(headers.filter((cell) => cell.dataset.stays !== undefined)),
    after: after >= 0 && part.scrollLeft >= columnPlace(part, after).left - always - 1,
  }
}

function same(a: ScrollReach, b: ScrollReach): boolean {
  return a.left === b.left && a.right === b.right && a.up === b.up && a.down === b.down && a.barRight === b.barRight && a.barBottom === b.barBottom && a.head === b.head && a.always === b.always && a.stays === b.stays && a.after === b.after
}

/**
 * What a part that scrolls has out of sight in each direction.
 *
 * A view shows a shadow at an edge only while content is out of sight at the edge, so
 * that a person sees that the part continues. The value changes only after the part
 * reaches an end or leaves an end, so a part with many rows does not render again for
 * each pixel.
 *
 * The hook also measures after the size of the part or the size of its first element
 * changes, because a wider window or other rows change what is out of sight.
 *
 * @returns The value, and the function that measures again, for the `onScroll` of the part.
 */
export function useScrollReach(part: RefObject<HTMLElement | null>): { reach: ScrollReach, measure: () => void } {
  const [reach, setReach] = useState(NOTHING)
  const measure = useCallback(() => {
    const element = part.current
    if (element === null) return
    const next = reachOf(element)
    setReach((before) => (same(before, next) ? before : next))
  }, [part])
  useEffect(() => {
    const element = part.current
    if (element === null) return
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    if (element.firstElementChild !== null) observer.observe(element.firstElementChild)
    return () => {
      observer.disconnect()
    }
  }, [part, measure])
  return { reach, measure }
}

/**
 * The classes of the shadow at an edge of a part that scrolls. The shadow is above the
 * content of the part, and lets the pointer through.
 */
export const SHADE = {
  right: "pointer-events-none absolute z-30 w-3 bg-linear-to-l from-gray-900/15 to-transparent",
  top: "pointer-events-none absolute z-30 h-3 bg-linear-to-b from-gray-900/15 to-transparent",
  bottom: "pointer-events-none absolute z-30 h-3 bg-linear-to-t from-gray-900/15 to-transparent",
} as const
