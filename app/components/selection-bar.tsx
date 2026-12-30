import type { ReactNode } from "react"

import type { View } from "~/search/conditions"

import { Button, ButtonLink } from "./button"
import { formatCount } from "./counts"
import { UNITS } from "./labels"
import { Problem } from "./problem"
import { STALE } from "./stale"
import { useKeptFocus } from "./use-kept-focus"

/**
 * Why the last change of the selected rows did not happen.
 *
 * - `refused`: The browser did not store the ids.
 * - `failed`: The web server did not return the ids of the matching rows.
 */
export type SelectionProblem = "refused" | "failed"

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

/** The text that tells why the selected rows did not change, and what a person does next. */
export function problemText(view: View, problem: SelectionProblem): string {
  return problem === "refused"
    ? `The browser did not store the selection, so the selection did not change. The selection can be too large for the storage of the browser. Select fewer ${UNITS[view][1]}, or allow this site to store data in the browser.`
    : `The web server did not return the matching ${UNITS[view][1]}, so the selection did not change. Reload the page.`
}

/** The text that tells why a person cannot press the button that selects all rows. */
export function noMatchText(view: View): string {
  return `No ${UNITS[view][0]} matches the conditions, so there is no ${UNITS[view][0]} to select.`
}

/**
 * The line above the table of a view with the selected rows: the number of selected
 * rows, the buttons that change the whole selection, and the steps with the selected rows.
 *
 * The texts of the buttons are short, because the line tells that the buttons are about
 * the selected rows. Each button has its whole name for a reader who does not see the page.
 *
 * The number counts every selected row, also a row that does not match the conditions,
 * because the selected rows stay after the conditions change.
 *
 * "Select all" and "Clear the selection" change many rows with one press, and the
 * browser keeps the selection. Therefore, the line offers "Undo" after such a press, so
 * that a person does not lose a selection of many single presses by one wrong press.
 *
 * "Clear the selection" and "Undo" leave the line after a press. The button that selects
 * all rows then gets the focus, or the next button if a person cannot press that button.
 * The button that selects all rows stays a button that a person can press while it waits
 * for the rows, so that it keeps the focus. A second press during the wait does nothing.
 *
 * @param count The number of selected rows of the view.
 * @param matching The number of rows that match the conditions. Without a matching row, "Select all" has no row to add, so a person cannot press the button, and the button tells why.
 * @param selectingAll Whether the view waits for the ids of the matching rows.
 * @param canUndo Whether the last change was "Select all" or "Clear the selection".
 * @param samplesHref The address of the Samples view with the active condition on the selected patients, or `null` for a view without the link.
 * @param exportSelected The button that exports the selected rows. The line shows the button only with a selected row, because an export of no row is a file without a row.
 * @param exportProblem The text of a problem with the export of the selected rows, or `null`.
 */
export function SelectionBar({ view, count, matching, selectingAll, canUndo, problem, samplesHref, exportSelected, exportProblem = null, onSelectAll, onClear, onUndo }: {
  view: View
  count: number
  matching: number
  selectingAll: boolean
  canUndo: boolean
  problem: SelectionProblem | null
  samplesHref: string | null
  exportSelected: ReactNode
  exportProblem?: string | null
  onSelectAll: () => void
  onClear: () => void
  onUndo: () => void
}) {
  const bar = useKeptFocus<HTMLDivElement>((part) => part.querySelector<HTMLElement>("button:not(:disabled)"))
  return (
    <div ref={bar} role="group" aria-label={`Selected ${UNITS[view][1]}`} className={`flex-none border-b px-3 py-2 ${count > 0 ? "border-view-line bg-view-tint" : "border-gray-100"}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p role="status" className={count > 0 ? "font-semibold" : "text-gray-500"}>{selectedCountText(view, count)}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button icon="list-checks" label={`Select all ${formatCount(matching)} matching ${UNITS[view][matching === 1 ? 0 : 1]}`} onPress={selectingAll ? undefined : onSelectAll} disabled={matching === 0 ? noMatchText(view) : false} busy={selectingAll}>
            {/* One element has the text, because a button puts a space between its parts. The number belongs to the result before a change of the conditions while the view waits for the next result. */}
            <span>
              {"Select all "}
              <span className={STALE}>{formatCount(matching)}</span>
            </span>
          </Button>
          {count > 0 && <Button icon="x" label="Clear the selection" onPress={onClear}>Clear</Button>}
          {canUndo && <Button icon="undo" onPress={onUndo}>Undo</Button>}
        </div>
        {count > 0 && (
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            {exportSelected}
            {samplesHref !== null && <ButtonLink to={samplesHref} look="fill" trailingIcon="arrow-right" label="Show samples of the selected patients">Show samples</ButtonLink>}
          </div>
        )}
      </div>
      {problem !== null && <Problem className="mt-1.5">{problemText(view, problem)}</Problem>}
      {exportProblem !== null && <Problem className="mt-1.5">{exportProblem}</Problem>}
    </div>
  )
}
