import { Link } from "react-router"

import type { View } from "~/search/conditions"

const VIEWS: readonly { view: View, name: string }[] = [
  { view: "patients", name: "Patients" },
  { view: "samples", name: "Samples" },
]

/**
 * The bar at the top of a view, in the color of the view: the name of the app, and the
 * links to the two views.
 *
 * @param hrefs The address of each view. The two addresses have the same conditions, so the conditions stay after a move to the other view.
 */
export function TopBar({ view, hrefs }: { view: View, hrefs: Record<View, string> }) {
  return (
    <header className="flex h-[46px] items-stretch gap-5 bg-view px-4 text-white">
      <h1 className="self-center text-[17px] font-semibold tracking-wide">MeDIA</h1>
      <nav className="flex gap-0.5" aria-label="Views">
        {VIEWS.map((item) => (
          <Link
            key={item.view}
            to={hrefs[item.view]}
            aria-current={item.view === view ? "page" : undefined}
            className={`flex items-center border-b-[3px] px-3.5 ${item.view === view ? "border-white font-semibold text-white" : "border-transparent text-white/80 hover:text-white"}`}
          >
            {item.name}
          </Link>
        ))}
      </nav>
    </header>
  )
}
