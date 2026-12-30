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
  /** The width of the columns of a table in the part that stay at the left edge, in pixels, or 0 for a part without such a column. The header cells of these columns have the attribute `data-stays`. */
  stays: number
}

const NOTHING: ScrollReach = { left: false, right: false, up: false, down: false, barRight: 0, barBottom: 0, head: 0, stays: 0 }

function reachOf(part: HTMLElement): ScrollReach {
  const head = part.querySelector("thead")
  return {
    left: part.scrollLeft > 1,
    right: part.scrollLeft < part.scrollWidth - part.clientWidth - 1,
    up: part.scrollTop > 1,
    down: part.scrollTop < part.scrollHeight - part.clientHeight - 1,
    barRight: part.offsetWidth - part.clientWidth,
    barBottom: part.offsetHeight - part.clientHeight,
    head: head === null ? 0 : head.offsetHeight,
    stays: [...part.querySelectorAll<HTMLElement>("thead [data-stays]")].reduce((width, cell) => width + cell.offsetWidth, 0),
  }
}

function same(a: ScrollReach, b: ScrollReach): boolean {
  return a.left === b.left && a.right === b.right && a.up === b.up && a.down === b.down && a.barRight === b.barRight && a.barBottom === b.barBottom && a.head === b.head && a.stays === b.stays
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
