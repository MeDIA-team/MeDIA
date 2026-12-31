import { useEffect, useMemo, useRef, useState } from "react"

import { browserTexts } from "~/browser-storage"
import type { View } from "~/search/conditions"
import { afterPress, withRows } from "~/search/selection"
import { SELECTED_KEY, parseSelected, selectedText } from "~/search/stored-selection"
import type { MatchingIdsData } from "~/search/view.server"

import type { SelectionProblem } from "./selection-bar"
import { useStoredText } from "./use-stored-text"

/** The selected rows of a view in the storage of the browser. */
export interface StoredSelection {
  /** The text of the storage, which changes with every change of the selected rows. */
  text: string | null
  /** The ids of the selected rows. */
  ids: ReadonlySet<string>
}

/**
 * The selected rows of a view. The component renders again after a change of the
 * selected rows, in this tab or in another tab. On the server, no row is selected.
 */
export function useStoredSelection(view: View): StoredSelection {
  const text = useStoredText(SELECTED_KEY[view])
  const ids = useMemo(() => new Set(parseSelected(text)), [text])
  return { text, ids }
}

/** The number of the selected rows that do not match the conditions of a result. */
export interface NotMatching {
  /** The result with the number. Another object stands for another result. */
  of: object
  /** The text of the storage with the selected rows of the number. */
  text: string | null
  count: number
}

/** The selected rows of a view, and the changes that the view offers. */
export interface Selection extends StoredSelection {
  /** The number of selected rows that do not match the conditions of the result. */
  notMatching: number
  /** Whether `notMatching` is the number for the selected rows of now. If not, then the view asks for the result again. */
  counted: boolean
  /** Why the last change did not happen, or `null` after a change that happened. A failure of the web server also ends with the next result. */
  problem: SelectionProblem | null
  /** Whether the view waits for the ids of the matching rows. */
  selectingAll: boolean
  /** Whether `undo` returns to the selected rows from before "Select all" or "Clear selection". */
  canUndo: boolean
  /** Changes the rows of a checkbox: one row, or the rows of the page. */
  press: (rows: readonly string[]) => void
  /** Adds all rows that match the conditions to the selected rows. */
  selectAll: () => void
  /** Removes every selected row, also a row that does not match the conditions. */
  clear: () => void
  undo: () => void
}

/**
 * The selected rows of a view, with the changes of the view.
 *
 * Each change starts from the ids of the storage at the time of the change, and not from
 * the ids of the last render. Therefore, a change in another tab, or a press during the
 * request of "Select all", is not lost.
 *
 * Only the web server knows which selected rows do not match the conditions. A checkbox
 * of the table and "Select all" change only rows that match, so their changes keep the
 * number of the other rows, and "Clear selection" leaves no row. After another change, for
 * example "Undo" or a change in another tab, the number is not known, and `counted` is false.
 *
 * @param requestMatchingIds Asks the web server for the ids of all rows that match the conditions of the view.
 * @param result The number of the selected rows that do not match, from the result on the page.
 */
export function useSelection(view: View, requestMatchingIds: (signal: AbortSignal) => Promise<MatchingIdsData>, result: NotMatching): Selection {
  const key = SELECTED_KEY[view]
  const stored = useStoredSelection(view)
  const [problem, setProblem] = useState<SelectionProblem | null>(null)
  const [selectingAll, setSelectingAll] = useState(false)
  // The texts of the storage before and after the last change of many rows, while a person can undo the change.
  const [undone, setUndone] = useState<{ before: string | null, after: string | null } | null>(null)
  // Another change after the change of many rows, in this tab or in another tab, ends the offer. The undo itself is such a change.
  if (undone !== null && undone.after !== stored.text) setUndone(null)
  // The number of the result, with the text of the storage after each change that keeps the number.
  const [known, setKnown] = useState(result)
  if (known.of !== result.of) {
    setKnown(result)
    // The rows that the web server did not return are the rows of the result from before.
    if (problem === "failed") setProblem(null)
  }

  const request = useRef<AbortController | null>(null)
  useEffect(() => () => {
    request.current?.abort()
  }, [])

  /**
   * Stores the ids after a change of rows that match the conditions of the result on the
   * page at the time of the press. The result can be another result after the wait of
   * "Select all", and its number is then not the number for the new ids.
   *
   * @param many Whether the change is a change of many rows, which a person can undo.
   * @returns Whether the browser stored the ids.
   */
  const store = (ids: readonly string[], many: boolean): boolean => {
    const before = browserTexts.read(key)
    const after = selectedText(ids)
    const done = browserTexts.write(key, after)
    setProblem(done ? null : "refused")
    // After a press that changes no selected row, a person can still undo the change from before.
    if (done && after !== before) setUndone(many ? { before, after } : null)
    if (done) setKnown((now) => (now.of === result.of && now.text === before ? { ...now, text: after } : now))
    return done
  }
  const current = (): string[] => parseSelected(browserTexts.read(key))
  /** Ends the wait of "Select all". The rows of the answer would come back after a change that removes the rows. */
  const endSelectAll = (): void => {
    request.current?.abort()
    setSelectingAll(false)
  }

  return {
    ...stored,
    // Another tab can leave fewer selected rows than the number of the result.
    notMatching: Math.min(known.count, stored.ids.size),
    counted: stored.ids.size === 0 || known.text === stored.text,
    problem,
    selectingAll,
    canUndo: undone !== null,
    press: (rows) => {
      store(afterPress(current(), rows), false)
    },
    selectAll: () => {
      request.current?.abort()
      const controller = new AbortController()
      request.current = controller
      setSelectingAll(true)
      const failed = (): void => {
        if (controller.signal.aborted) return
        setSelectingAll(false)
        setProblem("failed")
      }
      requestMatchingIds(controller.signal).then((data) => {
        if (data.status !== "ready") {
          failed()
          return
        }
        if (controller.signal.aborted) return
        setSelectingAll(false)
        store(withRows(current(), data.ids), true)
      }, failed)
    },
    clear: () => {
      endSelectAll()
      if (store([], true)) setKnown((now) => ({ ...now, text: null, count: 0 }))
    },
    undo: () => {
      if (undone === null) return
      endSelectAll()
      setProblem(browserTexts.write(key, undone.before) ? null : "refused")
    },
  }
}
