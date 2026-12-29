import type { ReactNode } from "react"
import { Link } from "react-router"

/**
 * A choice that is on or off, as a link to the view with the choice changed.
 *
 * The conditions of a view are in the URL, so a change of a choice is a move to another
 * URL. A link also works before the scripts of the page run.
 *
 * @param to The address of the view with the other state of the choice.
 * @param title The whole text of the choice, for a text that the pane cuts.
 */
export function CheckLink({ to, checked, title, muted = false, children }: { to: string, checked: boolean, title?: string, muted?: boolean, children: ReactNode }) {
  return (
    <Link
      to={to}
      role="checkbox"
      aria-checked={checked}
      title={title}
      // The view stays at its place, so that a person sees the choice that changed.
      preventScrollReset
      onKeyDown={(event) => {
        // A link follows only the Enter key, and a checkbox changes with the Space key.
        if (event.key !== " ") return
        event.preventDefault()
        event.currentTarget.click()
      }}
      className="group flex min-w-0 flex-1 items-center gap-1.5 rounded-sm py-px"
    >
      <span
        aria-hidden="true"
        className={`flex size-[13px] flex-none items-center justify-center rounded-[3px] border-[1.5px] ${checked ? "border-view bg-view" : "border-gray-400 bg-white group-hover:border-view"}`}
      >
        {checked && (
          <svg viewBox="0 0 12 12" className="size-2.5">
            <path d="M2.2 6.3 4.9 8.9 9.8 3.4" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
      <span className={`min-w-0 truncate ${muted && !checked ? "text-gray-400" : ""}`}>{children}</span>
    </Link>
  )
}
