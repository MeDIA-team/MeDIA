import type { ReactNode } from "react"
import { Link } from "react-router"

import { CheckMark, FIRST_LINE } from "./check-mark"
import { pressWithSpace } from "./keys"

/**
 * A choice that is on or off, as a link to the view with the choice changed.
 *
 * The conditions of a view are in the URL, so a change of a choice is a move to another
 * URL.
 *
 * A long text continues on the next line. A pane does not cut the text, because two
 * choices whose texts differ only at the end would then look the same. The box is at the
 * height of the first line.
 *
 * @param to The address of the view with the other state of the choice.
 * @param muted Whether the text is gray, for a choice that adds no row to the result.
 */
export function CheckLink({ to, checked, muted = false, children }: { to: string, checked: boolean, muted?: boolean, children: ReactNode }) {
  return (
    <Link
      to={to}
      role="checkbox"
      aria-checked={checked}
      onKeyDown={pressWithSpace}
      className="group -mx-1 flex min-w-0 flex-1 items-start gap-1.5 rounded-sm px-1 py-px transition-colors duration-150 hover:bg-view-tint active:bg-view-line"
    >
      <span className={FIRST_LINE}><CheckMark state={checked ? "on" : "off"} /></span>
      <span className={`min-w-0 [overflow-wrap:anywhere] ${muted && !checked ? "text-gray-500" : ""}`}>{children}</span>
    </Link>
  )
}
