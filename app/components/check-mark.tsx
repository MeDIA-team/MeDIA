import type { CheckState } from "~/search/columns"

/** The classes of the place of a mark before a text that can have more than one line: the mark is at the middle of the first line. */
export const FIRST_LINE = "flex h-[1lh] flex-none items-center"

/**
 * The box of a checkbox, in the color of the view: empty, with a check mark, or with a
 * line for a checkbox whose choices are partly on.
 *
 * The box is inside an element with the class `group`, so the box shows a pointer on that element.
 */
export function CheckMark({ state }: { state: CheckState }) {
  return (
    <span
      aria-hidden="true"
      className={`flex size-3.5 flex-none items-center justify-center rounded-[3px] border-[1.5px] transition-colors duration-150 ${state === "off" ? "border-gray-500 bg-white group-hover:border-view" : "border-view bg-view"}`}
    >
      {state !== "off" && (
        <svg viewBox="0 0 12 12" className="size-2.5">
          <path d={state === "on" ? "M2.2 6.3 4.9 8.9 9.8 3.4" : "M2.5 6h7"} fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  )
}
