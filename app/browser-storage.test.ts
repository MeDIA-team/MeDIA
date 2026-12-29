import { describe, expect, it } from "vitest"

import { fakeEvents, fakeStorage } from "./_storage"
import { browserTexts, storedTexts } from "./browser-storage"

describe("storedTexts", () => {
  it("reads the text of a key, and no text for a key without a text", () => {
    const stored = storedTexts(() => fakeStorage({ a: "1", empty: "" }), null)
    expect(stored.read("a")).toBe("1")
    expect(stored.read("empty")).toBe("")
    expect(stored.read("b")).toBeNull()
  })

  it("stores the text of a key, and removes the key for no text", () => {
    const storage = fakeStorage({ a: "1", b: "2" })
    const stored = storedTexts(() => storage, null)
    expect(stored.write("a", "3")).toBe(true)
    expect(stored.write("b", null)).toBe(true)
    expect(stored.write("c", "")).toBe(true)
    expect([...storage.texts]).toEqual([["a", "3"], ["c", ""]])
    expect(stored.read("a")).toBe("3")
    expect(stored.read("b")).toBeNull()
  })

  it("tells that a full storage did not store the text, and keeps the text from before", () => {
    const storage = fakeStorage({ a: "1" })
    const stored = storedTexts(() => storage, null)
    storage.full = true
    expect(stored.write("a", "2")).toBe(false)
    expect(stored.read("a")).toBe("1")
    // A full storage still removes a key.
    expect(stored.write("a", null)).toBe(true)
    expect(stored.read("a")).toBeNull()
  })

  it("has no text and stores no text if the browser refuses the storage", () => {
    const stored = storedTexts(() => {
      throw new DOMException("The operation is insecure.", "SecurityError")
    }, null)
    expect(stored.read("a")).toBeNull()
    expect(stored.write("a", "1")).toBe(false)
    expect(stored.write("a", null)).toBe(false)
  })

  it("calls a listener after a write in this tab, and not after a write that the storage refused", () => {
    const storage = fakeStorage()
    const stored = storedTexts(() => storage, null)
    const calls: string[] = []
    stored.subscribe(() => calls.push(`first ${stored.read("a") ?? "none"}`))
    stored.subscribe(() => calls.push("second"))
    stored.write("a", "1")
    expect(calls).toEqual(["first 1", "second"])
    stored.write("a", null)
    expect(calls).toEqual(["first 1", "second", "first none", "second"])
    storage.full = true
    stored.write("a", "2")
    expect(calls).toHaveLength(4)
  })

  it("calls a listener after a write in another tab", () => {
    const events = fakeEvents()
    const stored = storedTexts(() => fakeStorage(), events)
    let calls = 0
    stored.subscribe(() => {
      calls += 1
    })
    events.changeInOtherTab()
    expect(calls).toBe(1)
  })

  it("does not call a listener after the listener stopped, for a write in this tab and in another tab", () => {
    const events = fakeEvents()
    const stored = storedTexts(() => fakeStorage(), events)
    const calls: string[] = []
    const stop = stored.subscribe(() => calls.push("stopped"))
    stored.subscribe(() => calls.push("other"))
    stop()
    stored.write("a", "1")
    events.changeInOtherTab()
    expect(calls).toEqual(["other", "other"])
    expect(events.listeners.size).toBe(1)
  })
})

describe("browserTexts", () => {
  it("has no text and stores no text on a server, which has no window", () => {
    expect(browserTexts.read("media.columns.samples")).toBeNull()
    expect(browserTexts.write("media.columns.samples", "[]")).toBe(false)
    const stop = browserTexts.subscribe(() => undefined)
    stop()
  })
})
