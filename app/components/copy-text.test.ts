import { describe, expect, it } from "vitest"

import { copyText, type ClipboardMethods } from "./copy-text"

/** Ways that write each call into `calls`. Without a change, each way copies. */
function methods(over: Partial<ClipboardMethods> = {}): { calls: string[], given: ClipboardMethods } {
  const calls: string[] = []
  return {
    calls,
    given: {
      clipboard: {
        writeText: (text) => {
          calls.push(`clipboard:${text}`)
          return Promise.resolve()
        },
      },
      copySelection: (text) => {
        calls.push(`selection:${text}`)
        return true
      },
      show: (text) => {
        calls.push(`show:${text}`)
      },
      ...over,
    },
  }
}

describe("copyText", () => {
  it("uses only the Clipboard API if the Clipboard API takes the text", async () => {
    const { calls, given } = methods()
    await expect(copyText("/data/a.fastq", given)).resolves.toBe("copied")
    expect(calls).toEqual(["clipboard:/data/a.fastq"])
  })

  it("copies a selection in a page without the Clipboard API, such as a page from plain http", async () => {
    const { calls, given } = methods({ clipboard: undefined })
    await expect(copyText("P001", given)).resolves.toBe("copied")
    expect(calls).toEqual(["selection:P001"])
  })

  it("copies a selection after the Clipboard API refuses the text", async () => {
    const { calls, given } = methods({ clipboard: { writeText: () => Promise.reject(new Error("The page has no permission.")) } })
    await expect(copyText("P001", given)).resolves.toBe("copied")
    expect(calls).toEqual(["selection:P001"])
  })

  it("shows the text, and does not tell that it copied, after the copy of a selection fails", async () => {
    const { calls, given } = methods({ clipboard: undefined, copySelection: () => false })
    await expect(copyText("P001", given)).resolves.toBe("shown")
    expect(calls).toEqual(["show:P001"])
  })

  it("shows the text after the copy of a selection throws an error", async () => {
    const { calls, given } = methods({
      clipboard: { writeText: () => Promise.reject(new Error("The page has no permission.")) },
      copySelection: () => {
        throw new Error("The browser has no such command.")
      },
    })
    await expect(copyText("P001", given)).resolves.toBe("shown")
    expect(calls).toEqual(["show:P001"])
  })

  it("copies the empty text and a text with a line break as they are", async () => {
    const { calls, given } = methods()
    await copyText("", given)
    await copyText("a\nb\t", given)
    expect(calls).toEqual(["clipboard:", "clipboard:a\nb\t"])
  })
})
