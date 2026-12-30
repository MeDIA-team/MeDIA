import type { ReactNode } from "react"

import { FIRST_LINE } from "./check-mark"
import { Icon } from "./icon"

/**
 * A text that tells a problem: a change that a person asked for did not happen, or an
 * input is not a value.
 *
 * The text has an icon and a light red part behind it. A red text alone is close to the
 * color of the Patients view, and a person does not tell the two colors apart.
 *
 * The text is next to the control of the problem, so that a person sees the text at the
 * place of the press.
 *
 * @param id The id of the text, for the control that the text describes.
 */
export function Problem({ id, className = "", children }: { id?: string, className?: string, children: ReactNode }) {
  return (
    <p id={id} role="alert" className={`flex items-start gap-1.5 rounded border border-red-200 bg-red-50 px-2 py-1 text-fs-tiny text-red-800 ${className}`}>
      <span className={FIRST_LINE}><Icon name="triangle-alert" /></span>
      <span className="min-w-0">{children}</span>
    </p>
  )
}
