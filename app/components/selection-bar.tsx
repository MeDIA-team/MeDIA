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

/** The text of the number of selected rows that do not match the conditions, for example `(3 do not match the conditions)`. */
export function notMatchingText(count: number): string {
  return `(${formatCount(count)} ${count === 1 ? "does" : "do"} not match the conditions)`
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

/** The classes of the part with the steps with the selected rows, at the end of the line. */
const STEPS = "ml-auto flex flex-wrap items-center gap-1.5"

/** Controls that only keep their place: no person sees or presses them, and no reader tells them. */
function KeptPlace({ className = "", children }: { className?: string, children: ReactNode }) {
  return <div data-kept-place className={`invisible ${className}`}>{children}</div>
}

/**
 * The line above the table of a view with the selected rows: the number of selected
 * rows, the buttons that change the whole selection, and the steps with the selected rows.
 *
 * The buttons that clear and export the selected rows tell this in their texts, because
 * the Conditions pane has a button that exports the matching rows.
 *
 * The number counts every selected row, also a row that does not match the conditions,
 * because the selected rows stay after the conditions change. The table does not show
 * such a row, so the line tells how many selected rows do not match. This number belongs
 * to the result on the page, so it is pale while the view waits for the next result.
 *
 * Without a selected row, the line keeps the place of the buttons for the selected rows,
 * and a person does not see the buttons. In a narrow window, the line has two rows of
 * buttons after a person selects the first row. Without the kept place, the table moves
 * down at the press, and the pointer is then on another row. For the same reason, the
 * text of the number has the width of a number with three digits.
 *
 * "Select all" and "Clear selection" change many rows with one press, and the
 * browser keeps the selection. Therefore, the line offers "Undo" after such a press, so
 * that a person does not lose a selection of many single presses by one wrong press.
 *
 * "Clear selection" and "Undo" leave the line after a press. The button that selects
 * all rows then gets the focus, or the next button if a person cannot press that button.
 * The button that selects all rows stays a button that a person can press while it waits
 * for the rows, so that it keeps the focus. A second press during the wait does nothing.
 *
 * @param count The number of selected rows of the view.
 * @param notMatching The number of selected rows that do not match the conditions. The line shows no text for 0.
 * @param matching The number of rows that match the conditions. Without a matching row, "Select all" has no row to add, so a person cannot press the button, and the button tells why.
 * @param selectingAll Whether the view waits for the ids of the matching rows.
 * @param canUndo Whether the last change was "Select all" or "Clear selection".
 * @param samplesHref The address of the Samples view with the active condition on the selected patients, or `null` for a view without the link.
 * @param exportSelected The button that exports the selected rows. The line shows the button only with a selected row, because an export of no row is a file without a row.
 * @param exportProblem The text of a problem with the export of the selected rows, or `null`.
 */
export function SelectionBar({ view, count, notMatching, matching, selectingAll, canUndo, problem, samplesHref, exportSelected, exportProblem = null, onSelectAll, onClear, onUndo }: {
  view: View
  count: number
  notMatching: number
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
  const clear = <Button icon="x" onPress={onClear}>Clear selection</Button>
  const steps = (
    <>
      {exportSelected}
      {samplesHref !== null && <ButtonLink to={samplesHref} look="fill" trailingIcon="arrow-right" label="Show samples of the selected patients">Show samples</ButtonLink>}
    </>
  )
  return (
    <div ref={bar} role="group" aria-label={`Selected ${UNITS[view][1]}`} className={`flex-none border-b px-3 py-2 ${count > 0 ? "border-view-line bg-view-tint" : "border-gray-100"}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p role="status" className={`min-w-43 ${count > 0 ? "font-semibold" : "text-gray-500"}`}>
          {selectedCountText(view, count)}
          {notMatching > 0 && <span className={`font-normal ${STALE}`}>{` ${notMatchingText(notMatching)}`}</span>}
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button icon="list-checks" label={`Select all ${formatCount(matching)} matching ${UNITS[view][matching === 1 ? 0 : 1]}`} onPress={selectingAll ? undefined : onSelectAll} disabled={matching === 0 ? noMatchText(view) : false} busy={selectingAll}>
            {/* One element has the text, because a button puts a space between its parts. The number belongs to the result before a change of the conditions while the view waits for the next result. */}
            <span>
              {"Select all "}
              <span className={STALE}>{formatCount(matching)}</span>
            </span>
          </Button>
          {count > 0 && clear}
          {canUndo && <Button icon="undo" onPress={onUndo}>Undo</Button>}
          {count === 0 && <KeptPlace>{clear}</KeptPlace>}
        </div>
        {count > 0
          ? <div className={STEPS}>{steps}</div>
          : <KeptPlace className={STEPS}>{steps}</KeptPlace>}
      </div>
      {problem !== null && <Problem className="mt-1.5">{problemText(view, problem)}</Problem>}
      {exportProblem !== null && <Problem className="mt-1.5">{exportProblem}</Problem>}
    </div>
  )
}
