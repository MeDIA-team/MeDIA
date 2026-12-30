import { useEffect, useRef, type RefObject } from "react"

/**
 * Keeps the focus of the keyboard in a part of a view after the control with the focus
 * leaves the page or closes.
 *
 * A press removes some controls, for example the chip of a condition, or the button that
 * clears the selected rows. A browser then gives the focus to no control, and a person
 * who uses the keyboard starts again at the top of the page. The part moves the focus to
 * a control that stays.
 *
 * The part acts only while no control has the focus, and only after the control that had
 * the focus is not in the page or cannot be pressed. A person who moves the focus to
 * another place keeps the focus there.
 *
 * @param fallback Returns the control of the part that gets the focus, or `null` for a part that has no such control now.
 * @returns The ref of the part.
 */
export function useKeptFocus<T extends HTMLElement>(fallback: (part: T) => HTMLElement | null): RefObject<T | null> {
  const part = useRef<T>(null)
  // The control of the part that got the focus last, or `null` after the focus moved to a control outside the part.
  const last = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const onFocus = (event: FocusEvent): void => {
      const target = event.target
      last.current = target instanceof HTMLElement && part.current?.contains(target) === true ? target : null
    }
    document.addEventListener("focusin", onFocus)
    return () => {
      document.removeEventListener("focusin", onFocus)
    }
  }, [])
  // After each render, because a render is the time at which a control leaves the page.
  useEffect(() => {
    const element = part.current
    const focused = last.current
    if (element === null || focused === null) return
    if (focused.isConnected && !focused.matches(":disabled")) return
    last.current = null
    if (document.activeElement === null || document.activeElement === document.body) fallback(element)?.focus()
  })
  return part
}
