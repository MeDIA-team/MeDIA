import type { KeyboardEvent } from "react"

/**
 * Presses a link after the Space key. A browser follows a link only after the Enter key.
 * A person presses a control with the look of a checkbox, of a radio button, or of a
 * button with the Space key, and a browser scrolls the page for a Space key that no
 * control handles.
 *
 * A key that a person holds presses the link one time. The press can remove the link and
 * move the focus to another link, and a repeat of the key would press this link too.
 */
export function pressWithSpace(event: KeyboardEvent<HTMLAnchorElement>): void {
  if (event.key !== " ") return
  event.preventDefault()
  if (!event.repeat) event.currentTarget.click()
}
