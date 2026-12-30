import { useEffect, useRef, type ReactNode } from "react"
import { useLocation } from "react-router"

import { Icon } from "./icon"

/**
 * Closes a `details` element in the three ways that a list below a control needs: after
 * the Escape key, after a press outside the element, and after a move to another URL.
 * Without the hook, the list stays open over the table while a person does another thing.
 *
 * A move of the app does not load the page again, so the hook also closes the element
 * after the address changes. The Escape key returns the focus to the control, because
 * the focus can be on a link of the list, which is then out of sight.
 *
 * @returns The ref of the `details` element.
 */
export function useDismissible() {
  const box = useRef<HTMLDetailsElement>(null)
  const { key } = useLocation()

  useEffect(() => {
    const element = box.current
    if (!element?.open) return
    const hasFocus = document.activeElement !== null && element.contains(document.activeElement)
    element.open = false
    if (hasFocus) element.querySelector("summary")?.focus({ preventScroll: true })
  }, [key])

  useEffect(() => {
    const element = box.current
    if (element === null) return
    const onPress = (event: PointerEvent): void => {
      if (element.open && !(event.target instanceof Node && element.contains(event.target))) element.open = false
    }
    const onKey = (event: KeyboardEvent): void => {
      if (!element.open || event.key !== "Escape") return
      element.open = false
      element.querySelector("summary")?.focus()
    }
    document.addEventListener("pointerdown", onPress)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("pointerdown", onPress)
      document.removeEventListener("keydown", onKey)
    }
  }, [])

  return box
}

/** The classes of one choice in the list of a `Chooser`. The choice of the view now is bold, in the color of the view. */
export function menuItemClass(selected: boolean): string {
  return `block px-3 py-1.5 whitespace-nowrap transition-colors duration-150 hover:bg-view-tint focus-visible:-outline-offset-2 active:bg-view-line ${selected ? "font-bold text-view" : "text-gray-800"}`
}

/** The classes of a control that shares the line of a `Chooser`, at the right end of the `Chooser`. */
export const CHOOSER_SIDE = "inline-flex w-7 flex-none items-center justify-center rounded-r-full border-l border-view transition-colors duration-150"

/**
 * A control that names the choice of a view now, and opens the other choices in a list
 * below the control.
 *
 * Each choice is a link, because each choice is a URL of the view. Therefore, the control
 * is a `details` element and not a `select` element: an option of a `select` element
 * cannot be a link.
 *
 * The text that tells what a person chooses is next to the control, and not in the
 * control. The control then has only the choice.
 *
 * @param label The text that tells what a person chooses, for example `Sort by`.
 * @param value The choice of the view now.
 * @param beside A control at the right end that shares the line of the control, for a control that has no meaning without the choice.
 * @param children The links of the choices, each with `menuItemClass`.
 */
export function Chooser({ label, value, beside, children }: { label: string, value: string, beside?: ReactNode, children: ReactNode }) {
  const box = useDismissible()
  return (
    <span className="inline-flex items-center gap-2">
      <span className="text-gray-500">{label}</span>
      {/* The line belongs to the two controls together. Two lines next to each other would be one thick line. */}
      <span className="inline-flex items-stretch rounded-full border border-view bg-white text-view">
        <details ref={box} className="relative">
          <summary
            aria-label={`${label}: ${value}`}
            className={`flex h-6.5 cursor-pointer list-none items-center gap-1 pr-2 pl-3 font-medium whitespace-nowrap transition-colors duration-150 select-none hover:bg-view-tint active:bg-view-line [&::-webkit-details-marker]:hidden ${beside === undefined ? "rounded-full" : "rounded-l-full"}`}
          >
            <span className="max-w-48 truncate">{value}</span>
            <Icon name="chevron-down" />
          </summary>
          {/* The list is above the header of the table and above the columns that stay. */}
          <div className="absolute right-0 z-40 mt-1.5 flex max-h-96 min-w-full flex-col overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
            {children}
          </div>
        </details>
        {beside}
      </span>
    </span>
  )
}
