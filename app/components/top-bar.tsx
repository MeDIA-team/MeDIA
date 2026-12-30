import { Link } from "react-router"

import type { View } from "~/search/conditions"

import { formatCount } from "./counts"

const VIEWS: readonly { view: View, name: string }[] = [
  { view: "patients", name: "Patients" },
  { view: "samples", name: "Samples" },
]

/**
 * The bar at the top of a view, in the color of the view: the name of the app, the links
 * to the two views, and the number of selected patients.
 *
 * The number is in both views, because the selected patients connect the two views: a
 * person selects patients in the Patients view, and sees their samples in the Samples view.
 *
 * @param hrefs The address of each view. The two addresses have the same conditions, so the conditions stay after a move to the other view.
 * @param selectedPatients The number of selected patients, or `null` while the page does not know the number.
 */
export function TopBar({ view, hrefs, selectedPatients }: { view: View, hrefs: Record<View, string>, selectedPatients: number | null }) {
  return (
    <header className="flex h-[46px] flex-none items-stretch gap-5 bg-view px-4 text-white">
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
      {selectedPatients !== null && (
        <p className={`ml-auto self-center text-[12.5px] whitespace-nowrap tabular-nums ${selectedPatients === 0 ? "text-white/60" : ""}`}>
          {`Selected patients: ${formatCount(selectedPatients)}`}
        </p>
      )}
    </header>
  )
}
