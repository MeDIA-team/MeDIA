import type { ReactNode } from "react"

import type { CheckState } from "~/search/columns"

import { CheckMark } from "./check-mark"

/**
 * A choice that is on, off, or partly on, as a button.
 *
 * A choice that is in the URL is a link (`CheckLink`). This choice is in the storage of
 * the browser, so a press does not move to another URL.
 *
 * @param label The name of a choice without a text, for a reader who does not see the page.
 * @param title The whole text of the choice, for a text that the pane cuts.
 */
export function CheckButton({ state, onPress, label, title, children }: { state: CheckState, onPress: () => void, label?: string, title?: string, children?: ReactNode }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={state === "mixed" ? "mixed" : state === "on"}
      aria-label={label}
      title={title}
      onClick={onPress}
      className={`group flex min-w-0 cursor-pointer items-center gap-1.5 rounded-sm py-px text-left transition-colors duration-150 ${children === undefined ? "flex-none" : "-mx-1 flex-1 px-1 hover:bg-view-tint active:bg-view-line"}`}
    >
      <CheckMark state={state} />
      {children !== undefined && <span className="min-w-0 truncate">{children}</span>}
    </button>
  )
}
