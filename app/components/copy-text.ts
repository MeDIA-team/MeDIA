/**
 * The ways to put a text on the clipboard. `copyText` tries the ways in order. A test
 * gives its own ways, so the test needs no browser.
 */
export interface ClipboardMethods {
  /** The Clipboard API, or `undefined` for a page that the browser does not trust, such as a page from plain http. */
  clipboard: { writeText: (text: string) => Promise<void> } | undefined
  /** Copies a selection of the text with `execCommand`, and returns whether the browser tells that it copied. */
  copySelection: (text: string) => boolean
  /** Shows the text to the person, who then copies the text by hand. */
  show: (text: string) => void
}

/**
 * Puts a text on the clipboard. Returns `copied` for a text on the clipboard, and
 * `shown` for a text that the person sees instead.
 *
 * A browser has the Clipboard API only for a page from https or from the machine of the
 * browser, and the Clipboard API can refuse a text. Therefore, the copy of a selection
 * is the next way. If the two ways fail, then the person sees the text and copies the
 * text by hand. After a copy that fails without a message, a person pastes the text
 * that was on the clipboard before.
 */
export async function copyText(text: string, methods: ClipboardMethods): Promise<"copied" | "shown"> {
  if (methods.clipboard !== undefined) {
    try {
      await methods.clipboard.writeText(text)
      return "copied"
    } catch {
      // The Clipboard API refused the text, for example because the page has no permission.
    }
  }
  let copied: boolean
  try {
    copied = methods.copySelection(text)
  } catch {
    copied = false
  }
  if (copied) return "copied"
  methods.show(text)
  return "shown"
}

/**
 * Copies the text as the selection of a text area that a person does not see. The
 * selection moves the focus into the text area, so the focus returns to its element.
 */
function copySelection(text: string): boolean {
  const before = document.activeElement
  const area = document.createElement("textarea")
  area.value = text
  area.readOnly = true
  area.setAttribute("aria-hidden", "true")
  area.style.position = "fixed"
  area.style.top = "0"
  area.style.left = "0"
  area.style.opacity = "0"
  document.body.append(area)
  area.select()
  try {
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- No other way copies in a page from plain http.
    return document.execCommand("copy")
  } finally {
    area.remove()
    if (before instanceof HTMLElement) before.focus()
  }
}

/** The ways of the browser of the page. */
export function browserClipboard(): ClipboardMethods {
  return {
    clipboard: typeof navigator.clipboard === "undefined" ? undefined : navigator.clipboard,
    copySelection,
    show: (text) => {
      window.prompt("The browser cannot copy the text. Copy the text here:", text)
    },
  }
}
