import type { StoredTexts } from "../browser-storage"

import type { View } from "./conditions"

/**
 * The key of the local storage that has the ids of the selected rows of each view: the
 * patient ids for the Patients view, and the sample ids for the Samples view.
 */
export const SELECTED_KEY = { patients: "media.selected.patients", samples: "media.selected.samples" } as const satisfies Record<View, string>

/**
 * The ids of the selected rows from the text of the local storage, each id one time.
 *
 * @returns No id for no text, which is a person who selected no row. Also no id for a text that the app did not write, so that a view with such a text still works.
 */
export function parseSelected(text: string | null): string[] {
  if (text === null) return []
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return []
  }
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) return []
  return [...new Set<string>(value)]
}

/** The text of the local storage for the ids of the selected rows, or `null` for no id, which is a storage without the key. */
export function selectedText(ids: readonly string[]): string | null {
  return ids.length === 0 ? null : JSON.stringify(ids)
}

/** The ids of the selected rows of a view. */
export function readSelected(stored: StoredTexts, view: View): string[] {
  return parseSelected(stored.read(SELECTED_KEY[view]))
}

/**
 * Stores the ids of the selected rows of a view.
 *
 * @returns `false` if the browser did not store the ids, for example because the ids do not fit in the storage. The selected rows of the view are then the rows from before.
 */
export function writeSelected(stored: StoredTexts, view: View, ids: readonly string[]): boolean {
  return stored.write(SELECTED_KEY[view], selectedText(ids))
}
