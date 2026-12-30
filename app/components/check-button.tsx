import type { ReactNode } from "react"

import type { CheckState } from "~/search/columns"

import { CheckMark, FIRST_LINE } from "./check-mark"

/**
 * A choice that is on, off, or partly on, as a button.
 *
 * A choice that is in the URL is a link (`CheckLink`). This choice is in the storage of
 * the browser, so a press does not move to another URL.
 *
 * A long text continues on the next line, and the box is at the height of the first line.
 *
 * @param label The name of a choice without a text, for a reader who does not see the page.
 * @param title A text that the browser shows for the pointer on a choice without a text.
 * @param fill For a choice without a text in a cell of a table: the edge of the cell at which the box is. The button then fills the cell, so that a press anywhere in the cell changes the choice. The cell must be a positioned element without padding. The box is at the height of the first line of text of a cell with the padding of the table.
 */
export function CheckButton({ state, onPress, label, title, fill, children }: { state: CheckState, onPress: () => void, label?: string, title?: string, fill?: "top" | "bottom", children?: ReactNode }) {
  const place = children !== undefined
    ? "-mx-1 flex-1 items-start px-1 py-px hover:bg-view-tint active:bg-view-line"
    : fill === undefined
      ? "flex-none items-center py-px"
      : `absolute inset-0 pl-2.5 focus-visible:-outline-offset-2 ${fill === "top" ? "items-start pt-[9px]" : "items-end pb-[9px]"}`
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={state === "mixed" ? "mixed" : state === "on"}
      aria-label={label}
      title={title}
      onClick={onPress}
      className={`group flex min-w-0 cursor-pointer gap-1.5 rounded-sm text-left transition-colors duration-150 ${place}`}
    >
      {children === undefined ? <CheckMark state={state} /> : <span className={FIRST_LINE}><CheckMark state={state} /></span>}
      {children !== undefined && <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>}
    </button>
  )
}
