/** The part of the local storage of a browser that the app uses. */
export type TextStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">

/** The part of a window that tells about a change of the local storage in another tab. */
export type StorageEvents = Pick<Window, "addEventListener" | "removeEventListener">

/** The texts that the app keeps in the local storage of a browser. */
export interface StoredTexts {
  /** The text of a key, or `null` for a key without a text. */
  read: (key: string) => string | null
  /**
   * Stores the text of a key, or removes the key for `null`.
   *
   * @returns `false` if the browser did not store the text, for example because the storage is full. The text of the key is then the text from before.
   */
  write: (key: string, text: string | null) => boolean
  /**
   * Calls the listener after a change of a text, in this tab or in another tab.
   *
   * @returns The function that stops the calls.
   */
  subscribe: (listener: () => void) => () => void
}

/**
 * The texts in a storage.
 *
 * A browser can refuse the local storage, for example by a setting of the person. A read
 * then has no text, and a write does not store the text.
 *
 * @param storage Returns the storage. The function is called for each read and each write, so a server never needs a storage.
 * @param events The window of the tab, or `null` outside a browser.
 */
export function storedTexts(storage: () => TextStorage, events: StorageEvents | null): StoredTexts {
  const listeners = new Set<() => void>()
  return {
    read(key) {
      try {
        return storage().getItem(key)
      } catch {
        return null
      }
    },
    write(key, text) {
      try {
        if (text === null) storage().removeItem(key)
        else storage().setItem(key, text)
      } catch {
        return false
      }
      // The browser tells only the other tabs about a change.
      for (const listener of listeners) listener()
      return true
    },
    subscribe(listener) {
      listeners.add(listener)
      events?.addEventListener("storage", listener)
      return () => {
        listeners.delete(listener)
        events?.removeEventListener("storage", listener)
      }
    },
  }
}

/** The texts in the local storage of the browser of the page. On a server, a read has no text. */
export const browserTexts: StoredTexts = storedTexts(() => window.localStorage, typeof window === "undefined" ? null : window)
