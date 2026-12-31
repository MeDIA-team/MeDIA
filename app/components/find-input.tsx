import { Icon } from "./icon"

/** The classes of an input of a pane. */
// The line of the focus is on the line of the input. A line of the focus outside the input is a second line next to the first line.
export const INPUT = "rounded-[5px] border bg-white py-[3px] text-fs-small transition-colors duration-150 placeholder:text-gray-500 focus-visible:-outline-offset-1"

/**
 * The classes of the line of an input: gray, and red for an input with a problem. The
 * gray line is dark enough on white for a person who sees little contrast. The line of
 * the focus of an input with a problem is also red, so that the input differs from an
 * input without a problem while the input has the focus.
 */
export const INPUT_LINE = {
  plain: "border-gray-500/80 hover:border-gray-600",
  problem: "border-red-600 hover:border-red-700 focus-visible:outline-red-600",
} as const

/**
 * An input whose text shortens a list of a pane to the items with the text.
 *
 * @param label The name of the input for a reader who does not see the page.
 * @param onEnter Runs after a press of the Enter key, but not after the press that confirms the text of an input method, for example of Japanese.
 */
export function FindInput({ label, placeholder, value, onChange, onEnter }: { label: string, placeholder: string, value: string, onChange: (value: string) => void, onEnter?: () => void }) {
  return (
    <div className="relative">
      <Icon name="search" className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-fs-small text-gray-500" />
      <input
        type="search"
        value={value}
        onChange={(event) => {
          onChange(event.target.value)
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) onEnter?.()
        }}
        aria-label={label}
        placeholder={placeholder}
        className={`w-full pr-2 pl-7 ${INPUT} ${INPUT_LINE.plain}`}
      />
    </div>
  )
}
