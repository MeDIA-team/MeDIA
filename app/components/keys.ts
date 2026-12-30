import type { KeyboardEvent } from "react"

/**
 * Presses a link after the Space key. A browser follows a link only after the Enter key.
 * A person presses a control with the look of a checkbox, of a radio button, or of a
 * button with the Space key, and a browser scrolls the page for a Space key that no
 * control handles.
 */
export function pressWithSpace(event: KeyboardEvent<HTMLAnchorElement>): void {
  if (event.key !== " ") return
  event.preventDefault()
  event.currentTarget.click()
}
