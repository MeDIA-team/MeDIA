import type { StoredTexts } from "../browser-storage"

import type { View } from "./conditions"

/** The key of the local storage that has the columns of each view. Each view has its own columns. */
export const COLUMNS_KEY = { patients: "media.columns.patients", samples: "media.columns.samples" } as const satisfies Record<View, string>

/**
 * The texts of the chosen columns from the text of the local storage.
 *
 * @returns `null` for no text, which is a person who chose no columns. Also `null` for a text that the app did not write, so that a view with such a text still shows a table.
 */
export function parseColumns(text: string | null): string[] | null {
  if (text === null) return null
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return null
  }
  return Array.isArray(value) && value.every((item) => typeof item === "string") ? value : null
}

/** The texts of the chosen columns of a view, or `null` for a person who chose no columns. */
export function readColumns(stored: StoredTexts, view: View): string[] | null {
  return parseColumns(stored.read(COLUMNS_KEY[view]))
}

/**
 * Stores the texts of the chosen columns of a view, or removes them for `null`.
 *
 * @returns `false` if the browser did not store the columns. The columns of the view are then the columns from before.
 */
export function writeColumns(stored: StoredTexts, view: View, tokens: readonly string[] | null): boolean {
  return stored.write(COLUMNS_KEY[view], tokens === null ? null : JSON.stringify(tokens))
}
