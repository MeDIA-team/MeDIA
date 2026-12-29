import type { CheckState } from "./columns"

/**
 * The state of a checkbox for rows: on if every row is selected, off if no row is
 * selected, and mixed for a part of the rows. A checkbox without a row is off.
 *
 * @param rows The ids of the rows of the checkbox, each id one time.
 */
export function selectionState(selected: ReadonlySet<string>, rows: readonly string[]): CheckState {
  const count = rows.filter((id) => selected.has(id)).length
  if (count === 0) return "off"
  return count === rows.length ? "on" : "mixed"
}

/**
 * The selection with the rows. A selected row keeps its place, and the other rows follow
 * in their order, so the selection has each id one time.
 */
export function withRows(selected: readonly string[], rows: readonly string[]): string[] {
  return [...new Set([...selected, ...rows])]
}

/** The selection without the rows. The other selected rows keep their order. */
export function withoutRows(selected: readonly string[], rows: readonly string[]): string[] {
  const removed = new Set(rows)
  return selected.filter((id) => !removed.has(id))
}

/**
 * The selection after a press on a checkbox for rows. A checkbox that is on removes its
 * rows from the selection. A checkbox that is off or mixed adds every row, so a press
 * never leaves a part of the rows selected.
 */
export function afterPress(selected: readonly string[], rows: readonly string[]): string[] {
  return selectionState(new Set(selected), rows) === "on" ? withoutRows(selected, rows) : withRows(selected, rows)
}
