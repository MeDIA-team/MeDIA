import type { ReactNode } from "react"
import { Link } from "react-router"

import type { View } from "~/search/conditions"

import { formatCount } from "./counts"

/**
 * Why the last change of the selected rows did not happen.
 *
 * - `refused`: The browser did not store the ids.
 * - `failed`: The web server did not return the ids of the matching rows.
 */
export type SelectionProblem = "refused" | "failed"

const UNITS = { patients: ["patient", "patients"], samples: ["sample", "samples"] } as const satisfies Record<View, readonly [string, string]>

/** The text of a number of selected rows of a view, for example `5 patients selected`. */
export function selectedCountText(view: View, count: number): string {
  return `${formatCount(count)} ${UNITS[view][count === 1 ? 0 : 1]} selected`
}

/**
 * The text of the button that adds every matching row to the selected rows, for example
 * `Select all 83`. With the number, a person sees that the button stands for the rows of
 * every page, and not for the rows of one page as the checkbox of the header of the table.
 */
export function selectAllText(matching: number): string {
  return `Select all ${formatCount(matching)}`
}

/** The text that tells why the selected rows did not change. */
export function problemText(view: View, problem: SelectionProblem): string {
  return problem === "refused"
    ? "The browser did not store the selection, so the selection did not change. The selection can be too large for the storage of the browser."
    : `The web server did not return the matching ${UNITS[view][1]}, so the selection did not change. Open the page again.`
}

function BarButton({ onPress, disabled = false, busy = false, children }: { onPress: () => void, disabled?: boolean, busy?: boolean, children: ReactNode }) {
  return (
    <button type="button" onClick={onPress} disabled={disabled} aria-busy={busy ? true : undefined} className="cursor-pointer text-xs text-view hover:underline disabled:cursor-default disabled:text-gray-400 disabled:no-underline">
      {children}
    </button>
  )
}

/**
 * The line above the table of a view with the selected rows: the number of selected
 * rows, and the buttons that change the whole selection.
 *
 * The number counts every selected row, also a row that does not match the conditions,
 * because the selected rows stay after the conditions change.
 *
 * "Select all" and "Clear the selection" change many rows with one press, and the
 * browser keeps the selection. Therefore, the line offers "Undo" after such a press, so
 * that a person does not lose a selection of many single presses by one wrong press.
 *
 * @param count The number of selected rows of the view.
 * @param matching The number of rows that match the conditions. Without a matching row, "Select all" has no row to add, and a person cannot press the button.
 * @param selectingAll Whether the view waits for the ids of the matching rows.
 * @param canUndo Whether the last change was "Select all" or "Clear the selection".
 * @param samplesHref The address of the Samples view with the active condition on the selected patients, or `null` for a view without the link.
 * @param exportSelected The button that exports the selected rows. The line shows the button only with a selected row, because an export of no row is a file without a row.
 */
export function SelectionBar({ view, count, matching, selectingAll, canUndo, problem, samplesHref, exportSelected, onSelectAll, onClear, onUndo }: {
  view: View
  count: number
  matching: number
  selectingAll: boolean
  canUndo: boolean
  problem: SelectionProblem | null
  samplesHref: string | null
  exportSelected: ReactNode
  onSelectAll: () => void
  onClear: () => void
  onUndo: () => void
}) {
  return (
    <div role="group" aria-label={`Selected ${UNITS[view][1]}`} className={`flex-none border-b px-3 py-2 ${count > 0 ? "border-view-line bg-view-tint" : "border-gray-100"}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p role="status" className={count > 0 ? "font-semibold" : "text-gray-500"}>{selectedCountText(view, count)}</p>
        <BarButton onPress={onSelectAll} disabled={selectingAll || matching === 0} busy={selectingAll}>{selectAllText(matching)}</BarButton>
        {count > 0 && <BarButton onPress={onClear}>Clear the selection</BarButton>}
        {canUndo && <BarButton onPress={onUndo}>Undo</BarButton>}
        {count > 0 && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {exportSelected}
            {samplesHref !== null && (
              <Link to={samplesHref} className="rounded-md bg-view px-3 py-1 text-xs whitespace-nowrap text-white hover:opacity-90">
                {"Samples of the selected patients "}
                <span aria-hidden="true">→</span>
              </Link>
            )}
          </div>
        )}
      </div>
      {problem !== null && <p role="alert" className="mt-1 text-xs text-red-700">{problemText(view, problem)}</p>}
    </div>
  )
}
