import type { KeyboardEvent, ReactNode } from "react"
import { Link } from "react-router"

import { CheckMark } from "./check-mark"

/** Presses the link after the Space key. A link follows only the Enter key, and a checkbox or a radio button changes with the Space key. */
export function pressWithSpace(event: KeyboardEvent<HTMLAnchorElement>): void {
  if (event.key !== " ") return
  event.preventDefault()
  event.currentTarget.click()
}

/**
 * A choice that is on or off, as a link to the view with the choice changed.
 *
 * The conditions of a view are in the URL, so a change of a choice is a move to another
 * URL.
 *
 * @param to The address of the view with the other state of the choice.
 * @param title The whole text of the choice, for a text that the pane cuts.
 * @param wrap Whether a long text continues on the next line. Without `wrap`, the pane cuts a long text.
 */
export function CheckLink({ to, checked, title, muted = false, wrap = false, children }: { to: string, checked: boolean, title?: string, muted?: boolean, wrap?: boolean, children: ReactNode }) {
  return (
    <Link
      to={to}
      role="checkbox"
      aria-checked={checked}
      title={title}
      onKeyDown={pressWithSpace}
      className={`group -mx-1 flex min-w-0 flex-1 gap-1.5 rounded-sm px-1 py-px transition-colors duration-150 hover:bg-view-tint active:bg-view-line ${wrap ? "items-start" : "items-center"}`}
    >
      <span className={wrap ? "flex h-[1lh] flex-none items-center" : "contents"}><CheckMark state={checked ? "on" : "off"} /></span>
      <span className={`min-w-0 ${wrap ? "" : "truncate"} ${muted && !checked ? "text-gray-400" : ""}`}>{children}</span>
    </Link>
  )
}
