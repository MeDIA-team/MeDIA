import { useEffect, useState, type ReactNode } from "react"
import { Link, useNavigate } from "react-router"

import type { Config, DataTypeNode, Field } from "~/data-files/config"
import type { View } from "~/search/conditions"
import { byCodePoints, hrefOf, parseLimit, valuesHref, withDataType, withMode, withRange, withSelectedPatients, withValue, type UrlState } from "~/search/state"
import { SELECTED_KEY, parseSelected } from "~/search/stored-selection"
import { requestValues } from "~/search/view-request"
import type { FieldCounts, ValueCounts, ValuesData } from "~/search/view.server"

import { CheckLink } from "./check-link"
import { formatCount } from "./counts"
import { MODE_NAMES, NO_VALUE, fieldLabel, labelOf, valueText } from "./labels"
import { Pane, PaneSection } from "./pane"
import { STALE } from "./stale"
import { TreeMark } from "./tree-mark"
import { useStoredText } from "./use-stored-text"

/** The number of values that a field lists before a person opens the other values. */
export const FIRST_VALUES = 6

/** The time without a change of the text after which the pane asks for the values that contain the text, in milliseconds. */
const SEARCH_DELAY = 200

interface Shown {
  view: View
  config: Config
  /** The state that the links of the pane start from. */
  state: UrlState
}

/**
 * One choice of a condition: the checkbox with the text, and the count of the choice.
 *
 * @param count `null` while the pane does not know the count.
 */
function Choice({ to, checked, text, count }: { to: string, checked: boolean, text: string, count: number | null }) {
  return (
    <li className="flex items-center gap-2">
      <CheckLink to={to} checked={checked} title={text} muted={count === 0}>{text}</CheckLink>
      {count !== null && <span className={`flex-none text-xs tabular-nums ${count === 0 ? "text-gray-300" : "text-gray-500"} ${STALE}`}>{formatCount(count)}</span>}
    </li>
  )
}

function hasSelected(node: DataTypeNode, selected: ReadonlySet<string>): boolean {
  return node.child === undefined ? selected.has(node.id) : node.child.some((child) => hasSelected(child, selected))
}

/**
 * A group of data types, which a person opens and closes.
 *
 * A group is closed at first, so that the tree of a config file with many data types is
 * short. A group with a selected data type is open, so that a condition is in sight. The
 * group stays open after its last selected data type leaves the condition, because a
 * person often selects another data type of the same group next.
 */
function DataTypeGroup({ label, selectedInside, children }: { label: string, selectedInside: boolean, children: ReactNode }) {
  const [open, setOpen] = useState(selectedInside)
  const [before, setBefore] = useState(selectedInside)
  if (before !== selectedInside) {
    setBefore(selectedInside)
    if (selectedInside) setOpen(true)
  }
  return (
    <li>
      <details
        open={open}
        onToggle={(event) => {
          setOpen(event.currentTarget.open)
        }}
      >
        <summary className="flex cursor-pointer list-none items-center gap-1.5 py-px [&::-webkit-details-marker]:hidden">
          <span className="flex w-3 flex-none items-center justify-center"><TreeMark open={open} /></span>
          <span className="min-w-0 truncate">{label}</span>
        </summary>
        <ul className="pl-[18px]">{children}</ul>
      </details>
    </li>
  )
}

function DataTypeItems({ view, config, state, nodes, counts }: Shown & { nodes: readonly DataTypeNode[], counts: ReadonlyMap<string, number> }) {
  const selected = new Set(state.dataTypes.ids)
  return nodes.map((node) => (node.child === undefined
    ? (
        <Choice
          key={node.id}
          to={hrefOf(view, withDataType(config, state, node.id, !selected.has(node.id)))}
          checked={selected.has(node.id)}
          text={labelOf(node, node.id)}
          count={counts.get(node.id) ?? null}
        />
      )
    : (
        <DataTypeGroup key={node.id} label={labelOf(node, node.id)} selectedInside={hasSelected(node, selected)}>
          <DataTypeItems view={view} config={config} state={state} nodes={node.child} counts={counts} />
        </DataTypeGroup>
      )))
}

/** The condition on data types: the three modes, and the tree of the data types of the config file. */
function DataTypes({ view, config, state, counts }: Shown & { counts: ValueCounts["dataTypes"] }) {
  return (
    <PaneSection label={fieldLabel(config, "dataType")}>
      <div role="radiogroup" aria-label="How the condition combines the selected data types" className="mt-0.5 mb-1.5 inline-flex overflow-hidden rounded-md border border-gray-300 text-[11.5px]">
        {MODE_NAMES.map(({ mode, name, meaning }) => (
          <Link
            key={mode}
            to={hrefOf(view, withMode(state, mode))}
            role="radio"
            aria-checked={mode === state.dataTypes.mode}
            title={meaning}
            className={`border-r border-gray-300 px-2 py-0.5 whitespace-nowrap last:border-r-0 ${mode === state.dataTypes.mode ? "bg-view text-white" : "bg-white text-gray-600 hover:bg-view-tint"}`}
          >
            {name}
          </Link>
        ))}
      </div>
      <ul>
        <DataTypeItems view={view} config={config} state={state} nodes={config.selector.dataType} counts={new Map(counts.map((item) => [item.id, item.count]))} />
      </ul>
    </PaneSection>
  )
}

interface Item {
  value: string
  count: number | null
}

interface Values extends Shown {
  field: Field
  counts: FieldCounts
  /** The values of the condition of the field in the state. */
  chosen: ReadonlySet<string>
  /** The choice "no value", or `null` for a field without the choice. */
  noValue: ReactNode
}

function choiceOf({ view, config, state, field, chosen }: Values, item: Item): ReactNode {
  const checked = chosen.has(item.value)
  return <Choice key={item.value} to={hrefOf(view, withValue(config, state, field.id, item.value, !checked))} checked={checked} text={valueText(item.value)} count={item.count} />
}

/**
 * The values of a field with a few values: the first values, and the other values after a
 * person opens them. A value of the condition is always in sight.
 */
function ListedValues(props: Values & { values: readonly Item[] }) {
  const { values, counts, chosen, noValue } = props
  const [open, setOpen] = useState(false)
  // A URL can have a value that no sample has. A person needs the value in the list to remove the value.
  const listed = new Set(values.map((item) => item.value))
  const known = new Map(counts.selected.map((item) => [item.value, item.count]))
  const items = [...values, ...[...chosen].filter((value) => !listed.has(value)).map((value): Item => ({ value, count: known.get(value) ?? null }))]
    .sort((a, b) => byCodePoints(a.value, b.value))
  const first = items.filter((item, index) => index < FIRST_VALUES || chosen.has(item.value))
  const more = items.length - first.length
  return (
    <>
      <ul>
        {(open ? items : first).map((item) => choiceOf(props, item))}
        {noValue}
      </ul>
      {more > 0 && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open)
          }}
          className="mt-0.5 cursor-pointer text-xs text-view hover:underline"
        >
          {open ? "Fewer values" : `${more} more`}
        </button>
      )}
    </>
  )
}

/**
 * The values of a field with more values than a view lists: the values of the condition,
 * and the values that contain the text of the input. The web server finds the values,
 * because the browser does not have every value of such a field.
 */
function SearchedValues(props: Values) {
  const { view, state, field, counts, chosen, noValue } = props
  const label = labelOf(field, field.id)
  const [typed, setTyped] = useState("")
  const text = typed.trim()
  // The answer to the last request that ended, with the address of the request. The answer is `null` for a request that failed.
  const [last, setLast] = useState<{ href: string, data: ValuesData | null } | null>(null)
  // The counts depend on the conditions, so the address changes with the conditions, and the pane asks again.
  const href = valuesHref(view, state, field.id, text)
  // The counts also depend on the selected patients while the condition on the selected patients is active.
  const patientsText = useStoredText(SELECTED_KEY.patients)
  const sentPatients = view === "samples" && state.selectedPatients ? patientsText : null
  useEffect(() => {
    if (text === "") return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      requestValues(href, { selectedPatients: parseSelected(sentPatients) }, controller.signal).then((data) => {
        setLast({ href, data })
      }, () => {
        // The pane ends a request before the next request, and such a request is not a request that failed.
        if (!controller.signal.aborted) setLast({ href, data: null })
      })
    }, SEARCH_DELAY)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [text, href, sentPatients])

  // An answer for another text is not the answer for the text of the input. An answer for the same text and other conditions stays until the next answer, so that the values do not leave the pane for a moment.
  const data = last?.data ?? null
  const answer = text !== "" && data?.status === "ready" && data.field === field.id && data.text === text ? data.values : null
  // A request without values tells nothing about the next request, which has another address.
  const failed = text !== "" && last?.href === href && data?.status !== "ready"
  const found = new Set(answer?.values.map((item) => item.value))
  const known = new Map(counts.selected.map((item) => [item.value, item.count]))
  // The values of a condition are in ascending order in a state.
  const others = [...chosen].filter((value) => !found.has(value))
  return (
    <>
      <input
        type="search"
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value)
        }}
        aria-label={`Find a value of ${label}`}
        placeholder="Find a value…"
        className="mb-1 w-full rounded-[5px] border border-gray-300 bg-white px-2 py-[3px] text-xs placeholder:text-gray-400"
      />
      {(others.length > 0 || noValue !== null) && (
        <ul>
          {others.map((value) => choiceOf(props, { value, count: known.get(value) ?? null }))}
          {noValue}
        </ul>
      )}
      {text !== "" && answer === null && (
        <p className="mt-0.5 text-xs text-gray-400" role="status">{failed ? "The values are not available. Open the page again." : "Searching…"}</p>
      )}
      {answer !== null && (
        <>
          <ul aria-label={`Values of ${label} that contain the text`} className={others.length > 0 || noValue !== null ? "mt-1 border-t border-gray-100 pt-1" : ""}>
            {answer.values.map((item) => choiceOf(props, item))}
          </ul>
          <p className="mt-0.5 text-xs text-gray-400" role="status">
            {answer.total === 0
              ? "No value contains the text."
              : answer.total > answer.values.length
                ? `The first ${formatCount(answer.values.length)} of ${formatCount(answer.total)} values. Enter more text for fewer values.`
                : ""}
          </p>
        </>
      )}
    </>
  )
}

/** The condition of a `string` field: one choice for each value, and the choice "no value". */
function ValueField({ view, config, state, field, counts }: Shown & { field: Field, counts: FieldCounts }) {
  const condition = state.values.find((one) => one.field === field.id)
  const noValueChosen = condition?.noValue ?? false
  // "No value" of a field that has a value in every sample matches no sample, so the pane does not offer the choice.
  const noValue = counts.noValue !== null || noValueChosen
    ? <Choice to={hrefOf(view, withValue(config, state, field.id, null, !noValueChosen))} checked={noValueChosen} text={NO_VALUE} count={counts.noValue} />
    : null
  const props: Values = { view, config, state, field, counts, chosen: new Set(condition?.values ?? []), noValue }
  return (
    <PaneSection label={labelOf(field, field.id)}>
      {counts.values === null ? <SearchedValues {...props} /> : <ListedValues {...props} values={counts.values} />}
    </PaneSection>
  )
}

/**
 * The condition of an `integer` field or a `date` field: the two limits of a range.
 *
 * The pane searches after the Enter key and after the focus leaves an input, and not
 * after each key. The digits of a limit are other limits: for the lower limit 20, a
 * search after each key would first search for the lower limit 2.
 */
function RangeField({ view, config, state, field }: Shown & { field: Field }) {
  const label = labelOf(field, field.id)
  const range = state.ranges.find((one) => one.field === field.id)
  const min = range === undefined || range.min === null ? "" : String(range.min)
  const max = range === undefined || range.max === null ? "" : String(range.max)
  const [texts, setTexts] = useState({ min, max })
  const [before, setBefore] = useState({ min, max })
  const [invalid, setInvalid] = useState({ min: false, max: false })
  // The range of the state changed, for example after a person removed the condition above the table.
  if (before.min !== min || before.max !== max) {
    setBefore({ min, max })
    setTexts({ min, max })
    setInvalid({ min: false, max: false })
  }
  const navigate = useNavigate()

  const search = (): void => {
    const limits = { min: parseLimit(field.type, texts.min.trim()), max: parseLimit(field.type, texts.max.trim()) }
    setInvalid({ min: limits.min === undefined, max: limits.max === undefined })
    if (limits.min === undefined || limits.max === undefined) return
    // The focus also leaves an input that a person did not change.
    if ((limits.min === null ? "" : String(limits.min)) === min && (limits.max === null ? "" : String(limits.max)) === max) return
    void navigate(hrefOf(view, withRange(config, state, field.id, limits.min, limits.max)))
  }

  const input = (side: "min" | "max", name: string): ReactNode => (
    <input
      type={field.type === "date" ? "date" : "text"}
      inputMode={field.type === "integer" ? "numeric" : undefined}
      // A date of the data has a year of four digits.
      min={field.type === "date" ? "0001-01-01" : undefined}
      max={field.type === "date" ? "9999-12-31" : undefined}
      value={texts[side]}
      placeholder={name}
      aria-label={`${label}: ${name}`}
      aria-invalid={invalid[side] ? true : undefined}
      onChange={(event) => {
        setTexts({ ...texts, [side]: event.target.value })
      }}
      onBlur={search}
      onKeyDown={(event) => {
        if (event.key === "Enter") search()
      }}
      className={`w-0 min-w-0 flex-1 rounded-[5px] border bg-white px-2 py-[3px] text-xs tabular-nums placeholder:text-gray-400 ${invalid[side] ? "border-red-600" : "border-gray-300"}`}
    />
  )
  return (
    <PaneSection label={label}>
      <div className="flex items-center gap-1.5">
        {input("min", "from")}
        <span aria-hidden="true" className="text-gray-400">–</span>
        {input("max", "to")}
      </div>
      {(invalid.min || invalid.max) && (
        <p role="alert" className="mt-1 text-xs text-red-700">
          {field.type === "integer" ? "Enter an integer, or leave the limit empty." : "Enter a date from 0001-01-01 to 9999-12-31, or leave the limit empty."}
        </p>
      )}
    </PaneSection>
  )
}

/**
 * The condition on the selected patients: only the samples of the selected patients.
 *
 * The number next to the name is the number of selected patients, and not a count of
 * samples as the numbers next to the other choices. The choice also works without a
 * selected patient: no sample then matches, as the condition tells.
 */
function SelectedPatients({ view, state, count }: Pick<Shown, "view" | "state"> & { count: number }) {
  const active = state.selectedPatients
  const text = "Only the samples of the selected patients"
  return (
    <PaneSection label="Selected patients" note={formatCount(count)} marked={active}>
      <CheckLink to={hrefOf(view, withSelectedPatients(state, !active))} checked={active} title={text} muted={count === 0} wrap>{text}</CheckLink>
    </PaneSection>
  )
}

/**
 * The Conditions pane of a view: the condition on the selected patients in the Samples
 * view, the condition on data types, and then the condition of each field in the order
 * of the config file.
 *
 * A change of a condition is a move to another URL, so the pane has no conditions of its
 * own. Next to each value, the pane shows the count of the value.
 *
 * @param selectedPatients The number of selected patients.
 */
export function ConditionsPane({ view, config, state, valueCounts, selectedPatients }: Shown & { valueCounts: ValueCounts, selectedPatients: number }) {
  const countsOf = new Map(valueCounts.fields.map((counts) => [counts.field, counts]))
  return (
    <Pane title="Conditions">
      {view === "samples" && <SelectedPatients view={view} state={state} count={selectedPatients} />}
      <DataTypes view={view} config={config} state={state} counts={valueCounts.dataTypes} />
      {config.filter.fields.map((field) => {
        if (field.id === "dataType") return null
        if (field.type !== "string") return <RangeField key={field.id} view={view} config={config} state={state} field={field} />
        const counts = countsOf.get(field.id)
        return counts === undefined ? null : <ValueField key={field.id} view={view} config={config} state={state} field={field} counts={counts} />
      })}
    </Pane>
  )
}
