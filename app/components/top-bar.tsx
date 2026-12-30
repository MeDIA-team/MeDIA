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
 * The link of the open view has a white line below its text. The line is inside the bar,
 * away from the lower edge of the bar. At the edge, the line is next to the light color
 * of the page, and a person does not see the line as a part of the bar.
 *
 * @param hrefs The address of each view. The two addresses have the same conditions, so the conditions stay after a move to the other view.
 */
export function TopBar({ view, hrefs }: { view: View, hrefs: Record<View, string> }) {
  return (
    <header className="flex h-[46px] flex-none items-stretch gap-5 bg-view px-4 text-white">
      <h1 className="self-center text-fs-title font-semibold tracking-wide">MeDIA</h1>
      <nav className="flex gap-0.5" aria-label="Views">
        {VIEWS.map((item) => (
          <Link
            key={item.view}
            to={hrefs[item.view]}
            aria-current={item.view === view ? "page" : undefined}
            // The line of the focus is white, because the bar has the color of the view.
            className={`relative flex items-center px-3.5 transition-colors duration-150 after:absolute after:inset-x-3.5 after:bottom-1.5 after:h-[3px] after:rounded-full after:transition-colors after:duration-150 after:content-[''] hover:bg-white/10 focus-visible:-outline-offset-2 focus-visible:outline-white active:bg-white/20 ${item.view === view ? "font-semibold text-white after:bg-white" : "text-white/80 after:bg-transparent hover:text-white hover:after:bg-white/40"}`}
          >
            {item.name}
          </Link>
        ))}
      </nav>
    </header>
  )
}
