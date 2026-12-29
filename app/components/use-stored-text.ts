import { useSyncExternalStore } from "react"

import { browserTexts } from "~/browser-storage"

/**
 * The text of a key of the local storage of the browser, or `null` for a key without a
 * text. The component renders again after a change of the text, in this tab or in
 * another tab. On the server, the text is `null`.
 */
export function useStoredText(key: string): string | null {
  return useSyncExternalStore(browserTexts.subscribe, () => browserTexts.read(key), () => null)
}
