import { Link } from "react-router"

import type { Config } from "~/data-files/config"
import type { View } from "~/search/conditions"
import { hrefOf, withSelectedPatients, withoutCondition, withoutConditions, type UrlState } from "~/search/state"

import { formatCount } from "./counts"
import { MODE_NAMES, NO_VALUE, dataTypeLabel, fieldLabel, valueText } from "./labels"

/** The largest number of values that a chip shows. The title of the chip has every value. */
export const CHIP_VALUES = 3

export interface Chip {
  /** The `id` of the field of the condition, or `null` for the condition on the selected patients. */
  field: string | null
  /** The name of the field. The chip of two data types or more also has the mode, which then decides the result. */
  name: string
  values: string[]
  /** The address of the view without the condition. */
  href: string
}

function rangeText(min: number | string | null, max: number | string | null): string {
  if (min === null) return `to ${max ?? ""}`
  return max === null ? `from ${min}` : `${min} – ${max}`
}

/**
 * The conditions of a state, in the order of the Conditions pane: the condition on the
 * selected patients, the condition on data types, and then the condition of each field
 * in the order of the config file.
 *
 * @param selectedPatients The number of selected patients, which is the value of the condition on the selected patients. Only the Samples view has this condition.
 */
export function chipsOf(view: View, config: Config, state: UrlState, selectedPatients: number): Chip[] {
  const href = (field: string): string => hrefOf(view, withoutCondition(state, field))
  const selected: Chip[] = view === "samples" && state.selectedPatients
    ? [{ field: null, name: "Selected patients", values: [formatCount(selectedPatients)], href: hrefOf(view, withSelectedPatients(state, false)) }]
    : []
  const { ids, mode } = state.dataTypes
  const modeName = MODE_NAMES.find((item) => item.mode === mode)?.name ?? ""
  const dataTypes: Chip[] = ids.length === 0
    ? []
    : [{
        field: "dataType",
        // With one data type, the three modes match the same samples.
        name: ids.length === 1 ? fieldLabel(config, "dataType") : `${fieldLabel(config, "dataType")}, ${modeName.toLowerCase()}`,
        values: ids.map((id) => dataTypeLabel(config, id)),
        href: href("dataType"),
      }]
  return [...selected, ...dataTypes, ...config.filter.fields.flatMap((field): Chip[] => {
    const chip = (values: string[]): Chip => ({ field: field.id, name: fieldLabel(config, field.id), values, href: href(field.id) })
    return [
      ...state.values.filter((condition) => condition.field === field.id)
        .map((condition) => chip([...condition.values.map(valueText), ...(condition.noValue ? [NO_VALUE] : [])])),
      ...state.ranges.filter((range) => range.field === field.id).map((range) => chip([rangeText(range.min, range.max)])),
    ]
  })]
}

/**
 * The conditions of a view above the table, one chip for each field with a condition.
 * A chip removes its condition, and "Clear all" removes every condition. Without a
 * condition, the view has no chips.
 */
export function ConditionChips({ view, config, state, selectedPatients }: { view: View, config: Config, state: UrlState, selectedPatients: number }) {
  const chips = chipsOf(view, config, state, selectedPatients)
  if (chips.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-gray-100 px-3 py-2">
      <ul aria-label="Conditions of the result" className="contents">
        {chips.map((chip) => {
          const all = chip.values.join(", ")
          const more = chip.values.length - CHIP_VALUES
          return (
            <li key={chip.field === null ? "selected" : `field:${chip.field}`} title={`${chip.name}: ${all}`} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-view-line bg-view-tint py-px pr-1 pl-2.5 text-xs">
              <span className="min-w-0 truncate">{`${chip.name}: ${more > 0 ? `${chip.values.slice(0, CHIP_VALUES).join(", ")} +${more}` : all}`}</span>
              <Link to={chip.href} aria-label={`Remove the condition of ${chip.name}`} preventScrollReset className="flex size-4 flex-none items-center justify-center rounded-full text-gray-500 hover:bg-view hover:text-white">
                <span aria-hidden="true">×</span>
              </Link>
            </li>
          )
        })}
      </ul>
      <Link to={hrefOf(view, withoutConditions(state))} preventScrollReset className="text-xs text-view hover:underline">Clear all</Link>
    </div>
  )
}
