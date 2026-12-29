import type { StorageEvents, TextStorage } from "./browser-storage"

/** A storage in memory, in place of the local storage of a browser. */
export interface FakeStorage extends TextStorage {
  texts: Map<string, string>
  /** Whether the storage refuses every write, as a full storage does. */
  full: boolean
}

export function fakeStorage(texts: Record<string, string> = {}): FakeStorage {
  const storage: FakeStorage = {
    texts: new Map(Object.entries(texts)),
    full: false,
    getItem: (key) => storage.texts.get(key) ?? null,
    setItem: (key, text) => {
      if (storage.full) throw new DOMException("The quota has been exceeded.", "QuotaExceededError")
      storage.texts.set(key, text)
    },
    removeItem: (key) => {
      storage.texts.delete(key)
    },
  }
  return storage
}

/** The events of a window, in place of the window of a tab. `changeInOtherTab` calls the listeners as a browser does after another tab wrote. */
export interface FakeEvents extends StorageEvents {
  changeInOtherTab: () => void
  listeners: Set<unknown>
}

export function fakeEvents(): FakeEvents {
  const listeners = new Set<() => void>()
  return {
    listeners,
    addEventListener: ((type: string, listener: () => void) => {
      if (type === "storage") listeners.add(listener)
    }) as StorageEvents["addEventListener"],
    removeEventListener: ((type: string, listener: () => void) => {
      if (type === "storage") listeners.delete(listener)
    }) as StorageEvents["removeEventListener"],
    changeInOtherTab: () => {
      for (const listener of listeners) listener()
    },
  }
}
