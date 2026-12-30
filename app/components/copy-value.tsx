import { useEffect, useRef, useState } from "react"

import { browserClipboard, copyText } from "./copy-text"
import { Icon } from "./icon"
import { shortText } from "./short-text"

/** The time that a value shows the check mark after a copy, in milliseconds. */
const COPIED_MS = 2000

/**
 * A text value of a cell. A person presses the value to copy the whole value.
 *
 * A long value has an ellipsis in place of its middle (`shortText`), so a person cannot
 * select the whole value with the pointer. The title has the whole value.
 *
 * The icon shows only while the pointer or the focus is on the value, so that a table
 * with many values stays quiet. The icon is after the value, in the space between two
 * columns, so that a column is not wider for the icon.
 *
 * After a copy, the icon is a check mark for `COPIED_MS`, because a copy changes
 * nothing else on the screen. A status tells the copy to a reader who does not see the
 * page. The status is in the page from the start, because a reader may not hear a
 * status that enters the page together with its text.
 *
 * If the browser cannot copy, then the person sees the text (`copyText`), and the value
 * shows no check mark.
 *
 * @param startOnly Whether a long value has only its start, in a narrow column. For a value such as an id of random characters, which the start alone tells apart.
 */
export function CopyValue({ value, startOnly = false }: { value: string, startOnly?: boolean }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | null>(null)
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
  }, [])
  async function copy(): Promise<void> {
    if (await copyText(value, browserClipboard()) === "shown") return
    setCopied(true)
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      setCopied(false)
    }, COPIED_MS)
  }
  return (
    <>
      <button
        type="button"
        aria-label={`Copy ${value}`}
        title={value}
        onClick={() => {
          void copy()
        }}
        className="group/copy relative -mx-1 flex cursor-pointer items-center rounded-sm px-1 text-left transition-colors duration-150 hover:bg-view-tint active:bg-view-line"
      >
        <span className={startOnly ? "max-w-28 truncate" : "whitespace-nowrap"}>{startOnly ? value : shortText(value)}</span>
        <span className={`absolute top-1/2 left-full ml-0.5 -translate-y-1/2 font-sans text-fs-micro text-view ${copied ? "" : "invisible group-hover/copy:visible group-focus-visible/copy:visible"}`}>
          <Icon name={copied ? "check" : "copy"} />
        </span>
      </button>
      <span role="status" className="sr-only">{copied ? "Copied" : ""}</span>
    </>
  )
}
