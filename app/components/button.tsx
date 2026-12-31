import { useId, type MouseEvent, type ReactNode } from "react"
import { Link } from "react-router"

import { Icon, type IconName } from "./icon"
import { pressWithSpace } from "./keys"

/**
 * The two looks of a control that a person presses.
 *
 * - `fill`: The color of the view fills the control. The look is for the selected choice of a set, for the step to the other view, and for the first step after a view fails.
 * - `outline`: The control is white, with a line in the color of the view. The look is for every other control.
 *
 * A button is never only a text. A person sees the line or the color before the pointer
 * is on the button, and knows that the text is a button. The control that opens the rest
 * of a list does not have the look of a button (`MoreButton`).
 */
export type ButtonLook = "fill" | "outline"

/** `sm` is for a line above the table, `xs` is for a pane, and `2xs` is for the line of the name of a section of a pane. */
export type ButtonSize = "sm" | "xs" | "2xs"

const LOOK: Record<ButtonLook, string> = {
  fill: "border-view bg-view text-white hover:brightness-110 active:brightness-90",
  outline: "border-view bg-white text-view hover:bg-view-tint active:bg-view-line",
}

const CLOSED = "cursor-not-allowed border-gray-300 bg-white text-gray-400"

const SIZE: Record<ButtonSize, string> = {
  "sm": "h-7 gap-1.5 text-fs-small",
  "xs": "h-6 gap-1 text-fs-tiny",
  "2xs": "h-5 gap-0.5 text-fs-micro",
}

/** The space at the two ends of a control, which follows the text of the control. */
const WIDE: Record<ButtonSize, string> = { "sm": "px-2.5", "xs": "px-2", "2xs": "px-1.5" }

/**
 * The classes of a control with the look of a button.
 *
 * @param open Whether a person can press the control.
 */
export function buttonClass(look: ButtonLook, size: ButtonSize, open = true): string {
  return `inline-flex flex-none items-center justify-center rounded-md border font-medium whitespace-nowrap transition-colors duration-150 select-none ${SIZE[size]} ${WIDE[size]} ${open ? `cursor-pointer ${LOOK[look]}` : CLOSED}`
}

/**
 * The control that opens and closes the rest of a list in its place, for example the
 * other values of a field. The control is a bold text in the color of the view with an
 * arrow, and has no line: the control is a part of the list that it opens, like the name
 * of a group of a tree, and not a step of its own.
 *
 * @param more The number of items in the rest of the list.
 */
export function MoreButton({ open, more, className = "", onPress }: { open: boolean, more: number, className?: string, onPress: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onPress}
      className={`-mx-1 inline-flex cursor-pointer items-center gap-0.5 rounded-sm px-1 font-sans text-fs-tiny font-semibold whitespace-nowrap text-view transition-colors duration-150 select-none hover:bg-view-tint active:bg-view-line ${className}`}
    >
      {open ? "Show less" : `${String(more)} more`}
      {/* The arrow of an open list points back to the place where the list was cut. */}
      <Icon name="chevron-right" className={`transition-transform duration-150 ${open ? "-rotate-90" : ""}`} />
    </button>
  )
}

/**
 * The classes of one choice of a set of choices in one line, for example the modes of the
 * condition on data types. The choices share their lines, and the selected choice has the look `fill`.
 */
export function segmentClass(selected: boolean): string {
  return `-ml-px inline-flex h-6 min-w-8 flex-auto items-center justify-center border border-view px-1.5 text-fs-tiny whitespace-nowrap tabular-nums transition-colors duration-150 select-none first:ml-0 first:rounded-l-md last:rounded-r-md ${selected ? "relative bg-view font-medium text-white" : "bg-white text-view hover:bg-view-tint active:bg-view-line"}`
}

interface Content {
  look?: ButtonLook
  size?: ButtonSize
  /** The icon before the text. */
  icon?: IconName
  /** The icon after the text. */
  trailingIcon?: IconName
  children?: ReactNode
}

function content({ icon, trailingIcon, children }: Content, busy = false): ReactNode {
  return (
    <>
      {busy ? <Icon name="loader" className="animate-spin" /> : icon !== undefined && <Icon name={icon} />}
      {children}
      {trailingIcon !== undefined && <Icon name={trailingIcon} />}
    </>
  )
}

/**
 * A button.
 *
 * A button that a person cannot press stays in its place, so that the other controls do
 * not move. With a reason, the button shows the reason while the pointer is on the
 * button or the button has the focus. A browser shows no `title` of a button that a
 * person cannot press, so the button has a part of its own for the reason.
 *
 * @param disabled Whether a person cannot press the button, or the reason as a sentence.
 * @param busy Whether the button waits for the result of a press. The button then shows a turning mark in place of its icon.
 * @param reasonAt The side of the button at which the reason starts. A reason is wider than the button, so the reason of a button at the right end of a line starts at the right.
 */
export function Button({ look = "outline", size = "sm", type = "button", disabled = false, busy = false, reasonAt = "left", label, onPress, ...shown }: Content & {
  type?: "button" | "submit"
  disabled?: boolean | string
  busy?: boolean
  reasonAt?: "left" | "right"
  /** The name of a button for a reader who does not see the page: the name of a button without a text, or a longer name that has the short text of the button. */
  label?: string
  onPress?: () => void
}) {
  const reasonId = useId()
  const closed = disabled !== false
  const button = (described: string | undefined): ReactNode => (
    <button
      type={type}
      disabled={closed}
      aria-busy={busy ? true : undefined}
      aria-label={label}
      title={closed ? undefined : label}
      aria-describedby={described}
      onClick={onPress}
      className={described === undefined ? buttonClass(look, size, !closed) : `${buttonClass(look, size, !closed)} pointer-events-none`}
    >
      {content(shown, busy)}
    </button>
  )
  if (typeof disabled !== "string") return button(undefined)
  return (
    // The button lets the pointer through, and the part around the button can have the focus, because the button cannot.
    <span tabIndex={0} aria-describedby={reasonId} className="group/reason relative inline-flex flex-none cursor-not-allowed rounded-md">
      {button(reasonId)}
      <span
        id={reasonId}
        role="tooltip"
        className={`pointer-events-none absolute top-full z-40 mt-1 hidden w-max max-w-64 rounded-md bg-gray-900 px-2 py-1 text-left text-fs-tiny font-normal whitespace-normal text-white shadow-md group-hover/reason:block group-focus-visible/reason:block ${reasonAt === "left" ? "left-0" : "right-0"}`}
      >
        {disabled}
      </span>
    </span>
  )
}

/**
 * A link with the look of a button, for a change that is a move to another URL. The
 * Space key presses the link, as it presses a button.
 *
 * @param label A longer name for a reader who does not see the page, for a link with a short text. The name has the text of the link.
 * @param keepsFocus Whether the link gets the focus after a press removes the control with the focus from the pane of the link (`Pane`).
 */
export function ButtonLink({ to, look = "outline", size = "sm", label, keepsFocus = false, onPress, ...shown }: Content & { to: string, label?: string, keepsFocus?: boolean, onPress?: (event: MouseEvent) => void }) {
  return <Link to={to} onClick={onPress} onKeyDown={pressWithSpace} aria-label={label} title={label} data-keeps-focus={keepsFocus ? true : undefined} className={buttonClass(look, size)}>{content(shown)}</Link>
}
