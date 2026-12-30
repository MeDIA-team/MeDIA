import { Link } from "react-router"

import type { Config } from "~/data-files/config"
import type { View } from "~/search/conditions"
import { hrefOf, withSelectedPatients, withoutCondition, type UrlState } from "~/search/state"

import { formatCount } from "./counts"
import { Icon } from "./icon"
import { pressWithSpace } from "./keys"
import { MODE_NAMES, NO_VALUE, dataTypeLabel, fieldLabel, valueText } from "./labels"

/** The largest number of values that a chip shows. The title of the chip has every value. */
export const CHIP_VALUES = 3

export interface Chip {
  /** The `id` of the field of the condition, or `null` for the condition on the selected patients. */
  field: string | null
  /** The name of the field. */
  name: string
  /** How the condition combines its values, or `null` for a condition without such a text. The chip of two data types or more has the mode, which then decides the result. */
  note: string | null
  values: string[]
  /** The address of the view without the condition. */
  href: string
}

function rangeText(min: number | string | null, max: number | string | null): string {
  if (min === null) return `to ${max ?? ""}`
  return max === null ? `from ${min}` : `${min} – ${max}`
}

/** The address of the view without the condition of the field, or without the condition on the selected patients for `null`. */
export function hrefWithout(view: View, state: UrlState, field: string | null): string {
  return hrefOf(view, field === null ? withSelectedPatients(state, false) : withoutCondition(state, field))
}

/**
 * The conditions of a state, in the order of the Conditions pane: the condition on the
 * selected patients, the condition on data types, and then the condition of each field
 * in the order of the config file.
 *
 * @param selectedPatients The number of selected patients, which is the value of the condition on the selected patients. Only the Samples view has this condition.
 */
export function chipsOf(view: View, config: Config, state: UrlState, selectedPatients: number): Chip[] {
  const href = (field: string | null): string => hrefWithout(view, state, field)
  const selected: Chip[] = view === "samples" && state.selectedPatients
    ? [{ field: null, name: "Selected patients", note: null, values: [formatCount(selectedPatients)], href: href(null) }]
    : []
  const { ids, mode } = state.dataTypes
  const modeName = MODE_NAMES.find((item) => item.mode === mode)?.name ?? ""
  const dataTypes: Chip[] = ids.length === 0
    ? []
    : [{
        field: "dataType",
        name: fieldLabel(config, "dataType"),
        // With one data type, the three modes match the same samples.
        note: ids.length === 1 ? null : modeName,
        values: ids.map((id) => dataTypeLabel(config, id)),
        href: href("dataType"),
      }]
  return [...selected, ...dataTypes, ...config.filter.fields.flatMap((field): Chip[] => {
    const chip = (values: string[]): Chip => ({ field: field.id, name: fieldLabel(config, field.id), note: null, values, href: href(field.id) })
    return [
      ...state.values.filter((condition) => condition.field === field.id)
        .map((condition) => chip([...condition.values.map(valueText), ...(condition.noValue ? [NO_VALUE] : [])])),
      ...state.ranges.filter((range) => range.field === field.id).map((range) => chip([rangeText(range.min, range.max)])),
    ]
  })]
}

/**
 * The conditions of a view at the top of the Conditions pane, one chip for each field
 * with a condition. Without a condition, the pane has no chips.
 *
 * The chips are next to the choices that add a condition, and not above the table. A
 * person sees every condition in one place, and the lines above the table stay the same
 * after a change of a condition.
 *
 * The whole chip is the link that removes its condition, so the place for a press is
 * the chip and not a small mark. A chip has two parts: the name of the field in a gray
 * part, and the values. The gray parts have the same width, so the names are a column
 * that a person reads down, and the values start at the same place. A long value
 * continues on the next line and is not cut, because a person cannot read a condition
 * that is cut.
 *
 * A gray line is between two values of a chip. A value can have a comma, so commas
 * between the values do not tell how many values the condition has. The commas between
 * the values are only for a reader who does not see the page.
 */
export function ConditionChips({ chips }: { chips: readonly Chip[] }) {
  if (chips.length === 0) return null
  return (
    <ul aria-label="Applied conditions" className="flex flex-col gap-1">
      {chips.map((chip) => {
        const shown = chip.values.slice(0, CHIP_VALUES)
        const more = chip.values.length - shown.length
        return (
          <li key={chip.field === null ? "selected" : `field:${chip.field}`}>
            <Link
              to={chip.href}
              aria-label={`Remove the condition of ${chip.name}`}
              title={`${chip.name}: ${chip.note === null ? "" : `${chip.note}: `}${chip.values.join(", ")}`}
              onKeyDown={pressWithSpace}
              className="group/chip flex items-stretch overflow-hidden rounded border border-gray-500/80 bg-white text-fs-tiny transition-colors duration-150 hover:border-view hover:bg-view-tint focus-visible:-outline-offset-1 active:bg-view-line"
            >
              <span data-chip="field" className="w-28 flex-none border-r border-gray-500/80 bg-gray-100 px-2 py-1 font-semibold [overflow-wrap:anywhere] text-gray-600 transition-colors duration-150 group-hover/chip:border-view">{chip.name}</span>
              <span className="flex min-w-0 flex-1 items-start gap-2 px-2 py-1">
                <span data-chip="value" className="min-w-0 [overflow-wrap:anywhere]">
                  {chip.note !== null && <span className="text-gray-500">{`${chip.note}: `}</span>}
                  {shown.map((value, index) => (
                    <span key={index}>
                      {value}
                      {index < shown.length - 1 && (
                        <>
                          <span className="sr-only">, </span>
                          <span aria-hidden="true" className="mx-1.5 inline-block h-[0.9em] border-l border-gray-400 align-[-0.1em]" />
                        </>
                      )}
                    </span>
                  ))}
                  {more > 0 && <span className="text-gray-500">{` +${String(more)}`}</span>}
                </span>
                <Icon name="x" className="mt-px ml-auto text-gray-500 transition-colors duration-150 group-hover/chip:text-view" />
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
