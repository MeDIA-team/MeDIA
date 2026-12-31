import { useEffect, useRef } from "react"
import { Link } from "react-router"

import type { View } from "~/search/conditions"

const VIEWS: readonly { view: View, name: string }[] = [
  { view: "patients", name: "Patients" },
  { view: "samples", name: "Samples" },
]

/** The view of the bar that the page showed last, and whether the view failed, or `null` before the first bar. */
let shown: { view: View, failed: boolean } | null = null

/**
 * The bar at the top of a view, in the color of the view: the name of the app, and the
 * links to the two views.
 *
 * The link of the open view has a white line below its text. The line is inside the bar,
 * away from the lower edge of the bar. At the edge, the line is next to the light color
 * of the page, and a person does not see the line as a part of the bar.
 *
 * A move to the other view replaces every control of the page, so the control with the
 * focus leaves the page. The link of the open view then gets the focus, so that a person
 * who uses the keyboard continues from the start of the new view, and a reader who does
 * not see the page hears which view is open. The link also gets the focus after a view
 * that failed shows its result, because the button that asks again leaves the page.
 *
 * @param hrefs The address of each view. The two addresses have the same conditions, so the conditions stay after a move to the other view.
 * @param failed Whether the view failed, and shows no result.
 */
export function TopBar({ view, hrefs, failed = false }: { view: View, hrefs: Record<View, string>, failed?: boolean }) {
  const links = useRef<HTMLElement>(null)
  useEffect(() => {
    const before = shown
    shown = { view, failed }
    if (before === null || (before.view === view && (failed || !before.failed))) return
    if (document.activeElement === null || document.activeElement === document.body) links.current?.querySelector<HTMLElement>("[aria-current=page]")?.focus()
  }, [view, failed])
  return (
    <header className="flex h-[46px] flex-none items-stretch gap-5 bg-view px-4 text-white">
      <h1 className="self-center text-fs-title font-semibold tracking-wide">MeDIA</h1>
      <nav ref={links} className="flex gap-0.5" aria-label="Views">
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
